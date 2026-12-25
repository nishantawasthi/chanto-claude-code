import { atom, read, update } from 'claude-code'
import type { EngineInterface, Hook, On, PromptOrigin, Register, SessionState, Timer } from 'claude-code'

import { formatBand } from '../band/band-layout'
import { sessionsNeedingYou, type NeedsYouSession } from '../band/needs-you'
import { deleteGoneEntries, deleteSessionEntry, readSessionEntries, writeSessionEntry } from '../progress/progress-files'
import { PROGRESS_SECTION_ID, PROGRESS_TOOL_NAME, progressPromptSection, WHEN_TO_CALL_PROGRESS, WHEN_TO_SEND_NEEDS_YOU } from '../progress/progress-prompt'
import {
  addRunningAgent,
  applyProgressUpdate,
  closeRequest,
  dropOldAgents,
  finishRunningAgent,
  formatStepLines,
  parseProgressUpdate,
  STEP_STATES,
  type ProgressUpdate,
  type SessionEntry,
} from '../progress/progress-model'
import type { WaitKind } from '../types'

type SessionWaitReason = NonNullable<SessionState['waitingFor']>

// An open dialog is missing here, because a menu the user opened waits on nobody else.
const WAIT_KINDS: Partial<Record<SessionWaitReason, WaitKind>> = {
  'permission prompt': 'permission',
  'sandbox request': 'permission',
  'worker request': 'permission',
  'input needed': 'question',
  'goal proposal': 'question',
}

// An agent's report and another session's message arrive as prompts too, and they answer nothing.
const USER_PROMPT_ORIGINS: ReadonlySet<PromptOrigin['kind']> = new Set(['composer', 'bridge'])

const HEARTBEAT_MS = 30_000
const NEEDS_YOU_REFRESH_MS = 10_000
// The tint from the approved mockup, so the band reads as a panel apart from the chat.
const BAND_BACKGROUND = '#282C37'
const BAND_GAP_ROWS_ABOVE = 1
const STEPS_PANE = 'session-progress-steps'
const PATH_SEPARATORS = /[\\/]/

// A /clear or a resume puts another conversation in this process, so the timers keep running for it.
const CONVERSATION_REPLACED_REASONS: ReadonlySet<string> = new Set(['clear', 'resume'])

const PROGRESS_TOOL = {
  name: 'progress',
  description: `Shows this session's task and its steps to the user. Call it ${WHEN_TO_CALL_PROGRESS}. ${WHEN_TO_SEND_NEEDS_YOU}`,
  isDeferred: false,
  inputSchema: {
    type: 'object',
    properties: {
      task: { type: 'string' },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: { title: { type: 'string' }, state: { type: 'string', enum: STEP_STATES } },
          required: ['title', 'state'],
        },
      },
      needsYou: { type: 'string' },
    },
  },
} as const

// Values in $.state outlive a hot reload; the shape tags let a later version decline an older entry.
const sessionEntry = atom({ plugin: 'session-progress', key: 'entry' } as const, null, { shape: 'entry-1' })
const needsYouSessions = atom({ plugin: 'session-progress', key: 'needsYou' } as const, [] as NeedsYouSession[], {
  shape: 'needs-you-3',
})

async function describeTerminal($: EngineInterface): Promise<Pick<SessionEntry, 'sessionName' | 'tmuxTarget' | 'rexBlock'>> {
  const folderName = (await $.session.cwd()).split(PATH_SEPARATORS).filter(Boolean).at(-1) ?? 'session'
  const rexBlock = await $.env.get('REX_BLOCK')
  const rexFields = rexBlock === undefined ? {} : { rexBlock }
  const tmuxPane = await $.env.get('TMUX_PANE')
  if ((await $.env.get('TMUX')) === undefined || tmuxPane === undefined) return { sessionName: folderName, ...rexFields }

  const tmuxFormat = '#{window_name}\t#{session_name}:#{window_index}'
  const { exitCode, stdout } = await $.process.run(['tmux', 'display-message', '-p', '-t', tmuxPane, tmuxFormat])
  const [windowName, tmuxTarget] = stdout.trim().split('\t')
  if (exitCode !== 0 || !windowName) return { sessionName: folderName, ...rexFields }

  return { sessionName: windowName, tmuxTarget, ...rexFields }
}

async function describeSession($: EngineInterface): Promise<Pick<SessionEntry, 'sessionName' | 'tmuxTarget' | 'rexBlock' | 'startedAtMs'>> {
  const { startedAt } = await $.session.usage()

  return { ...(await describeTerminal($)), startedAtMs: startedAt }
}

async function newEntry($: EngineInterface): Promise<SessionEntry> {
  return {
    sessionId: await $.session.id(),
    ...(await describeSession($)),
    isBusy: false,
    steps: [],
    agents: [],
    heartbeatAtMs: await $.clock.now(),
  }
}

let heartbeat: Timer | undefined
let needsYouRefresh: Timer | undefined
let pendingWrite: Promise<void> = Promise.resolve()

// A heartbeat in flight, an agent report at exit or an aborted turn can land after session.end; these ids stay unwritten.
const endedSessionIds = new Set<string>()

// One write at a time, each of the state as it is when the write starts, so an older state never lands last.
function writeLatestEntry($: EngineInterface): Promise<void> {
  const queuedWrite = pendingWrite.then(async () => {
    const latestEntry = await read($, sessionEntry)
    if (latestEntry !== null && !endedSessionIds.has(latestEntry.sessionId)) await writeSessionEntry($, latestEntry)
  })
  // The caller awaits queuedWrite and gets its error; the queue itself goes on to the next write.
  pendingWrite = queuedWrite.catch(() => undefined)

  return queuedWrite
}

async function saveEntry($: EngineInterface, change: (entry: SessionEntry) => SessionEntry): Promise<void> {
  const sessionId = await $.session.id()
  const heldEntry = await read($, sessionEntry)
  const startingEntry = heldEntry?.sessionId === sessionId ? heldEntry : await newEntry($)
  const nowMs = await $.clock.now()

  await update($, sessionEntry, storedEntry => {
    if (endedSessionIds.has(sessionId)) return storedEntry

    return { ...dropOldAgents(change(storedEntry ?? startingEntry), nowMs), sessionId, heartbeatAtMs: nowMs }
  })
  await writeLatestEntry($)
}

async function saveHeartbeat($: EngineInterface): Promise<void> {
  const sessionDescription = await describeSession($)
  await saveEntry($, entry => ({ ...entry, ...sessionDescription }))
}

// The new conversation's id may only be in place once the chain below has ended the old one.
async function saveNextConversation($: EngineInterface, endedSessionId: string): Promise<void> {
  const nextSessionId = await $.session.id()

  if (nextSessionId !== endedSessionId) {
    endedSessionIds.delete(nextSessionId)
    await saveEntry($, entry => entry)
  }
}

async function refreshNeedsYou($: EngineInterface): Promise<void> {
  const ownSessionId = (await read($, sessionEntry))?.sessionId
  const needing = sessionsNeedingYou(await readSessionEntries($), ownSessionId, await $.clock.now())
  const shown = await read($, needsYouSessions)
  if (JSON.stringify(shown) !== JSON.stringify(needing)) await update($, needsYouSessions, () => needing)
}

function logFailure($: EngineInterface, operation: string, sessionId: string, error: unknown): void {
  const cause = error instanceof Error ? error.message : String(error)
  $.ui.log(`session-progress could not ${operation} for session ${sessionId}: ${cause}`, { to: 'debug' })
}

async function refreshNeedsYouOrLog($: EngineInterface, startedSessionId: string): Promise<void> {
  await refreshNeedsYou($).catch((error: unknown) =>
    logFailure($, 'read the other sessions for the Needs you line', startedSessionId, error),
  )
}

async function saveHeartbeatOrLog($: EngineInterface, startedSessionId: string): Promise<void> {
  await saveHeartbeat($).catch((error: unknown) => logFailure($, 'save the heartbeat', startedSessionId, error))
}

// A /clear keeps both timers, so later failures are logged under the id of the conversation that started them.
function startHeartbeat($: EngineInterface, startedSessionId: string): void {
  heartbeat?.cancel()
  heartbeat = $.clock.every(HEARTBEAT_MS, () => void saveHeartbeatOrLog($, startedSessionId))
}

function startNeedsYouRefresh($: EngineInterface, startedSessionId: string): void {
  needsYouRefresh?.cancel()
  needsYouRefresh = $.clock.every(NEEDS_YOU_REFRESH_MS, () => void refreshNeedsYouOrLog($, startedSessionId))
}

const startSession: Hook<'session.start'> = async ($, e, next) => {
  await $.tool.register(PROGRESS_TOOL)
  await $.command.register({
    name: 'progress',
    description: "Show this session's steps",
  })
  const sessionId = await $.session.id()
  endedSessionIds.delete(sessionId)
  const isWaiting = (await $.session.info()).state?.status === 'waiting'
  await saveEntry($, ({ waitingOn, ...entry }) => (isWaiting && waitingOn !== undefined ? { ...entry, waitingOn } : entry))
  startHeartbeat($, sessionId)
  startNeedsYouRefresh($, sessionId)

  const started = await next(e)
  void deleteGoneEntries($, sessionId, await $.clock.now()).catch((error: unknown) =>
    logFailure($, 'delete the files of gone sessions', sessionId, error),
  )
  void refreshNeedsYouOrLog($, sessionId)

  return started
}

const endSession: Hook<'session.end'> = async ($, e, next) => {
  const isConversationReplaced = CONVERSATION_REPLACED_REASONS.has(e.reason)
  if (!isConversationReplaced) {
    heartbeat?.cancel()
    needsYouRefresh?.cancel()
  }
  endedSessionIds.add(e.sessionId)

  await pendingWrite
  await deleteSessionEntry($, e.sessionId)
  if (!isConversationReplaced) return next(e)

  await update($, sessionEntry, () => null)
  const ended = await next(e)
  await saveNextConversation($, e.sessionId)

  return ended
}

function registerSessionHooks(on: On): void {
  on('session.start', startSession)
  on('session.end', endSession)
  on('session.state', trackWaitOnUser)
}

function registerProgressTool(on: On): void {
  on('tool.offer', { tool: PROGRESS_TOOL_NAME }, ($, e, next) => (e.agentId === undefined ? next(e) : { isOffered: false }))

  on('tool.run', { tool: PROGRESS_TOOL_NAME }, async ($, e) => {
    if (e.agentId !== undefined) return { deny: 'progress belongs to the main session; a subagent call changes nothing.' }

    const progressUpdate = parseProgressUpdate(e)
    if (progressUpdate === undefined) {
      return { deny: `progress needs a task and steps, each with a title and a state of ${STEP_STATES.join(', ')}, or needsYou alone.` }
    }

    const nowMs = await $.clock.now()
    await saveEntry($, entry => applyProgressUpdate(entry, progressUpdate, nowMs))

    return { result: describeShown(progressUpdate) }
  })
}

function describeShown({ plan, ask }: ProgressUpdate): string {
  const shownPlan = plan === undefined ? [] : [`Shown: ${plan.task}, ${plan.steps.length} steps.`]
  const shownRequest = ask === undefined ? [] : [`Needs you: ${ask}.`]

  return [...shownPlan, ...shownRequest].join(' ')
}

const trackSpawnedAgent: Hook<'agent.spawn'> = async ($, e, next) => {
  const spawned = await next(e)
  const isReportedBack = e.workflow === undefined && e.isTeammate === undefined
  if (spawned.deny !== undefined || spawned.agentId === undefined || !isReportedBack) return spawned

  const agent = { id: spawned.agentId, agentType: e.subagentType, description: e.description, startedAtMs: await $.clock.now() }
  await saveEntry($, entry => addRunningAgent(entry, agent))

  return spawned
}

const finishReportedAgent: Hook<'agent.report'> = async ($, e, next) => {
  const finishedAtMs = await $.clock.now()
  await saveEntry($, entry => finishRunningAgent(entry, e.agentId, { finishedAtMs, outcome: e.status }))

  return next(e)
}

function registerPromptSection(on: On): void {
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    const isTeammatePrompt = e.traits.includes('teammate')
    const isBandDrawn = e.surfaces.length > 0
    const hasProgressSection = composed.sections.some(section => section.id === PROGRESS_SECTION_ID)
    const progressSection = progressPromptSection(e.tools)
    if (isTeammatePrompt || !isBandDrawn || hasProgressSection || progressSection === undefined) return composed

    return { sections: [...composed.sections, progressSection] }
  })
}

function registerAgentHooks(on: On): void {
  on('agent.spawn', trackSpawnedAgent)
  on('agent.report', finishReportedAgent)
}

function registerTurnHooks(on: On): void {
  on('prompt.submit', async ($, e, next) => {
    if (USER_PROMPT_ORIGINS.has(e.origin.kind) && e.isMeta === undefined) await saveEntry($, closeRequest)

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await saveEntry($, ({ lastTurn, ...entry }) => ({ ...entry, isBusy: true }))

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      const lastTurn = { endedAtMs: await $.clock.now(), isAnswered: e.reason === 'answer' }
      await saveEntry($, entry => ({ ...entry, isBusy: false, lastTurn }))
    }

    return next(e)
  })
}

const trackWaitOnUser: Hook<'session.state'> = async ($, e, next) => {
  const kind = e.waitingFor && WAIT_KINDS[e.waitingFor]
  const savedKind = (await read($, sessionEntry))?.waitingOn?.kind

  if (kind !== savedKind) {
    const sinceMs = await $.clock.now()
    await saveEntry($, ({ waitingOn, ...entry }) => (kind === undefined ? entry : { ...entry, waitingOn: { kind, sinceMs } }))
  }

  return next(e)
}

function registerBand(on: On): void {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const entry = await read($, sessionEntry)
    const { bodyColumns, isWorking, maxRows } = e.props
    const needsYou = await read($, needsYouSessions)
    const gapRows = maxRows > BAND_GAP_ROWS_ABOVE ? BAND_GAP_ROWS_ABOVE : 0
    const bandSize = { widthColumns: bodyColumns, maxRows: maxRows - gapRows }
    const band = formatBand(entry, await $.clock.now(), bandSize, { isWorking, needsYou })
    if (e.props.hasSurvey || band === undefined) return next(e)

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column" marginTop={gapRows} backgroundColor={BAND_BACKGROUND}>
        {band.rows.map(row => (
          <Text wrap="truncate-end">
            {row.map(segment => (
              <Text color={segment.color} dimColor={segment.isDim} bold={segment.isBold}>
                {segment.text}
              </Text>
            ))}
          </Text>
        ))}
      </Box>
    )
  })
}

function registerStepsPane(on: On): void {
  on('command.run', { command: 'progress' }, async $ => {
    await $.ui.open({ id: STEPS_PANE, title: 'Progress' })

    return { text: 'Progress pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: STEPS_PANE }, async ($, e) => {
    const lines = formatStepLines(await read($, sessionEntry), await $.clock.now(), e.props.bodyColumns)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        {lines.map(line => (
          <Text>{line}</Text>
        ))}
      </Box>
    )
  })
}

export const register: Register = on => {
  registerSessionHooks(on)
  registerProgressTool(on)
  registerPromptSection(on)
  registerAgentHooks(on)
  registerTurnHooks(on)
  registerBand(on)
  registerStepsPane(on)
}
