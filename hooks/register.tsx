import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import { deleteSessionEntry, readLiveEntries, writeSessionEntry } from './progress-files'
import {
  addRunningAgent,
  applyProgressUpdate,
  buildSessionRows,
  dropAbandonedAgents,
  formatBand,
  formatStepLines,
  parseProgressUpdate,
  removeRunningAgent,
  STEP_STATES,
  type SessionEntry,
} from './progress-model'

const HEARTBEAT_MS = 30_000
const LIVE_PANE_REFRESH_MS = 3_000
const STEPS_PANE = 'session-progress-steps'
const LIVE_PANE = 'session-progress-all'
const ALL_SESSIONS_ARGUMENT = 'all'

// A /clear or a resume puts another conversation in this process, so the timers keep running for it.
const CONVERSATION_REPLACED_REASONS: ReadonlySet<string> = new Set(['clear', 'resume'])

const PROGRESS_TOOL = {
  name: 'progress',
  description: "Show this session's task and its steps to the user; send the whole list each time a step changes.",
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
    },
    required: ['task', 'steps'],
  },
} as const

// Values in $.state outlive a hot reload; the shape tags let a later version decline an older entry.
const sessionEntry = atom({ plugin: 'session-progress', key: 'entry' } as const, null, { shape: 'entry-1' })
const liveEntries = atom({ plugin: 'session-progress', key: 'liveEntries' } as const, [], { shape: 'live-entries-1' })

async function describeTerminal($: EngineInterface): Promise<Pick<SessionEntry, 'sessionName' | 'tmuxTarget'>> {
  const folderName = (await $.session.cwd()).split('/').filter(Boolean).at(-1) ?? 'session'
  const tmuxPane = await $.env.get('TMUX_PANE')
  if ((await $.env.get('TMUX')) === undefined || tmuxPane === undefined) return { sessionName: folderName }

  const tmuxFormat = '#{window_name}\t#{session_name}:#{window_index}'
  const { exitCode, stdout } = await $.process.run(['tmux', 'display-message', '-p', '-t', tmuxPane, tmuxFormat])
  const [windowName, tmuxTarget] = stdout.trim().split('\t')
  if (exitCode !== 0 || !windowName) return { sessionName: folderName }

  return { sessionName: windowName, tmuxTarget }
}

async function newEntry($: EngineInterface): Promise<SessionEntry> {
  return {
    sessionId: await $.session.id(),
    ...(await describeTerminal($)),
    isBusy: false,
    steps: [],
    agents: [],
    heartbeatAtMs: await $.clock.now(),
  }
}

let heartbeat: Timer | undefined
let livePaneRefresh: Timer | undefined
let pendingWrite: Promise<void> = Promise.resolve()

// A heartbeat in flight, an agent report at exit or an aborted turn can land after session.end; these ids stay unwritten.
const endedSessionIds = new Set<string>()

// One write at a time, each of the state as it is when the write starts, so an older state never lands last.
function writeLatestEntry($: EngineInterface): Promise<void> {
  const queuedWrite = pendingWrite.then(async () => {
    const latestEntry = await read($, sessionEntry)
    if (latestEntry !== null && !endedSessionIds.has(latestEntry.sessionId)) await writeSessionEntry($, latestEntry)
  })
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

    return { ...dropAbandonedAgents(change(storedEntry ?? startingEntry), nowMs), sessionId, heartbeatAtMs: nowMs }
  })
  await writeLatestEntry($)
}

async function saveHeartbeat($: EngineInterface): Promise<void> {
  const terminal = await describeTerminal($)
  await saveEntry($, entry => ({ ...entry, ...terminal }))
}

// The new conversation's id may only be in place once the chain below has ended the old one.
async function saveNextConversation($: EngineInterface, endedSessionId: string): Promise<void> {
  const nextSessionId = await $.session.id()

  if (nextSessionId !== endedSessionId) {
    endedSessionIds.delete(nextSessionId)
    await saveEntry($, entry => entry)
  }
}

async function isPaneOpen($: EngineInterface, paneId: string): Promise<boolean> {
  return (await $.ui.panes()).some(pane => pane.id === paneId)
}

async function refreshLiveEntries($: EngineInterface): Promise<void> {
  const entries = await readLiveEntries($, await $.clock.now())
  await update($, liveEntries, () => entries)
}

function startHeartbeat($: EngineInterface): void {
  heartbeat?.cancel()
  heartbeat = $.clock.every(HEARTBEAT_MS, () => void saveHeartbeat($))
}

function startLivePaneRefresh($: EngineInterface): void {
  livePaneRefresh?.cancel()
  livePaneRefresh = $.clock.every(LIVE_PANE_REFRESH_MS, async () => {
    if (await isPaneOpen($, LIVE_PANE)) return refreshLiveEntries($)

    livePaneRefresh?.cancel()
  })
}

function stopTimers(): void {
  heartbeat?.cancel()
  livePaneRefresh?.cancel()
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register(PROGRESS_TOOL)
    await $.command.register({
      name: 'progress',
      description: "Show this session's steps, or every live session with all",
      argumentHint: '[all]',
    })
    endedSessionIds.delete(await $.session.id())
    await saveEntry($, entry => entry)
    startHeartbeat($)

    if (await isPaneOpen($, LIVE_PANE)) startLivePaneRefresh($)

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    const isConversationReplaced = CONVERSATION_REPLACED_REASONS.has(e.reason)
    if (!isConversationReplaced) stopTimers()
    endedSessionIds.add(e.sessionId)

    await pendingWrite
    await deleteSessionEntry($, e.sessionId)
    if (!isConversationReplaced) return next(e)

    await update($, sessionEntry, () => null)
    const ended = await next(e)
    await saveNextConversation($, e.sessionId)

    return ended
  })

  on('tool.offer', { tool: 'mcp__session-progress__progress' }, ($, e, next) =>
    e.agentId === undefined ? next(e) : { isOffered: false },
  )

  on('tool.run', { tool: 'mcp__session-progress__progress' }, async ($, e) => {
    if (e.agentId !== undefined) return { deny: 'progress belongs to the main session; a subagent call changes nothing.' }

    const progressUpdate = parseProgressUpdate(e)
    if (progressUpdate === undefined) {
      return { deny: `progress needs a task and steps, each with a title and a state of ${STEP_STATES.join(', ')}.` }
    }

    const nowMs = await $.clock.now()
    await saveEntry($, entry => applyProgressUpdate(entry, progressUpdate, nowMs))

    return { result: `Shown: ${progressUpdate.task}, ${progressUpdate.steps.length} steps.` }
  })

  on('agent.spawn', async ($, e, next) => {
    const spawned = await next(e)
    const isReportedBack = e.workflow === undefined && e.isTeammate === undefined
    if (spawned.deny !== undefined || spawned.agentId === undefined || !isReportedBack) return spawned

    const agent = { id: spawned.agentId, agentType: e.subagentType, description: e.description, startedAtMs: await $.clock.now() }
    await saveEntry($, entry => addRunningAgent(entry, agent))

    return spawned
  })

  on('agent.report', async ($, e, next) => {
    await saveEntry($, entry => removeRunningAgent(entry, e.agentId))

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await saveEntry($, entry => ({ ...entry, isBusy: true }))

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await saveEntry($, entry => ({ ...entry, isBusy: false }))

    return next(e)
  })

  on('command.run', { command: 'progress' }, async ($, e) => {
    const scope = e.args.trim()

    if (scope === '') {
      await $.ui.open({ id: STEPS_PANE, title: 'Progress' })
      return { text: 'Progress pane opened.' }
    }

    if (scope === ALL_SESSIONS_ARGUMENT) {
      await refreshLiveEntries($)
      await $.ui.open({ id: LIVE_PANE, title: 'All sessions' })
      startLivePaneRefresh($)
      return { text: 'All sessions pane opened.' }
    }

    return { text: 'Use /progress for this session, or /progress all for every live session.' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const entry = await read($, sessionEntry)
    const { bodyColumns, isWorking } = e.props
    const band = entry === null ? undefined : formatBand(entry, await $.clock.now(), bodyColumns, { isWorking })
    if (e.props.hasSurvey || band === undefined) return next(e)

    const { Text } = $.ui.resolve(e)

    return <Text dimColor={band.isIdle}>{band.text}</Text>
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

  on('ui.render', { component: 'Pane', requestId: LIVE_PANE }, async ($, e) => {
    const rows = buildSessionRows(await read($, liveEntries), await $.clock.now(), e.props.bodyColumns)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        {rows.map(row => (
          <Text>{row}</Text>
        ))}
      </Box>
    )
  })
}
