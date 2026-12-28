<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/header-dark.svg">
  <img alt="The word ちゃんと written stroke by stroke on four practice-sheet squares, with small red stroke numbers, then a red flower circle that a teacher gives for good work. Beside it: chanto, Claude Code plugins for careful, plain work. Below it: chanto means properly, the way it should be done." src="assets/header-light.svg" width="880">
</picture>

[![CI](https://github.com/nishantawasthi/chanto-claude-code/actions/workflows/ci.yml/badge.svg)](https://github.com/nishantawasthi/chanto-claude-code/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/nishantawasthi/chanto-claude-code)](https://github.com/nishantawasthi/chanto-claude-code/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](#license)

| Plugin | What it does | Needs Node |
|---|---|:---:|
| [`context-guard`](#context-guard) | Cuts long script results before Claude reads them and saves each one whole | yes |
| [`clean-code-guard`](#clean-code-guard) | Stops vague names, comments that narrate the code, walls of code and swallowed errors before Claude writes them | yes |
| [`clear-replies`](#clear-replies) | Short replies that say how the work stands and what you do next, with buttons for a simpler or longer version | no |
| [`agent-ready-docs`](#agent-ready-docs) | One docs layout for every repo, so people and agents find each fact in one read, and commands that show where work stands and hand it to a fresh session | yes |
| [`session-progress`](#session-progress) | Shows the current task and its steps above the prompt | yes |
| [`session-board`](#session-board) | A local web page with the progress of every running session | yes |

> [!TIP]
> These steps are written so that a person or their Claude can follow them. If you are Claude helping someone install, ask which plugins they want, check Node first, then run the commands below.

<br>

---

## Install

### 1. Check what you need

- [Claude Code](https://code.claude.com/docs/en/setup) and git.
- Node.js 22.18 or newer for the five plugins marked above. The current LTS release works.

Run `node --version`. It should print `v22.18.0` or higher. On an older Node those plugins fail to load with `ERR_UNKNOWN_FILE_EXTENSION` and the guard's checks are off.

| System | Install Node with |
|---|---|
| macOS | `brew install node`, or the installer from [nodejs.org](https://nodejs.org) |
| Windows | `winget install OpenJS.NodeJS.LTS`, or the installer. Open a new terminal afterwards so it finds `node` |
| Linux | The binaries from nodejs.org or a version manager such as [fnm](https://github.com/Schniz/fnm). Package managers often ship an older Node |

### 2. Add the marketplace and the plugins

The same on macOS, Windows and Linux. Install only the plugins you want:

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install context-guard@chanto
claude plugin install clean-code-guard@chanto
claude plugin install clear-replies@chanto
claude plugin install agent-ready-docs@chanto
claude plugin install session-progress@chanto
claude plugin install session-board@chanto
```

Inside a Claude Code session, the same commands work with a slash, as `/plugin install context-guard@chanto`.

### 3. Start a new session

The plugins load in the next session.

<br>

---

## Updates

Claude Code updates plugins by itself only from Anthropic's own marketplaces, so new chanto releases do not arrive on their own.

| You want | Do this |
|---|---|
| Automatic updates | Run `/plugin`, open the Marketplaces tab, pick `chanto` and turn on auto-update |
| One update now | `claude plugin marketplace update chanto`, then `claude plugin update <plugin>@chanto` |
| To stay on one release | Add the marketplace with a tag: `claude plugin marketplace add nishantawasthi/chanto-claude-code#v1.1.0` |

New versions load in the next session.

<br>

---

## context-guard

Cuts large Code Mode script results before Claude reads them, so one long log cannot fill the context window.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/context-guard-clip-dark.gif">
  <img alt="A demo project's failing test run prints 393,570 characters. Without context-guard, Claude reads about 30,000 of them, the start and the end, and misses the error in the middle. With context-guard it reads 7,526, and the outline names the error with its line number." src="assets/context-guard-clip-light.gif" width="880">
</picture>

- A script result over 8,000 characters is cut before Claude reads it. When an agent runs the script, the limit is 4,000, because an agent reads its whole context again at every step.
- The whole result is saved to a file first.
- The cut result keeps its start and its end. A note between them names the file and outlines the cut lines: errors and test totals first, then headings, file paths and returned keys, each with its line number. A long line shows its start and its size, and a JSON result lists its keys with their sizes.
- Claude reads back only the lines it needs.
- Claude Code also cuts a result on its own, at about 30,000 characters, and saves it to a file. context-guard cuts sooner, at a size you set, adds the outline and counts its cuts in `/context-guard:report`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-context-guard-dark.svg">
  <img alt="context-guard in numbers, from one user's log of 2026-12-18 to 2026-12-28, agents included: about 129 million characters kept out of the context, counting each result as at most 30,000 characters. 17,168 long results cut in 186 sessions. 1,221 read-backs, about 7 per 100 cuts. The largest result, a failing test run, was cut from 712,663 characters to 3,846." src="assets/stats-context-guard-light.svg" width="880">
</picture>

The numbers come from one user's log, 2026-12-18 to 2026-12-28, agents included. Each result counts as at most 30,000 characters, because Claude Code cuts there itself.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/context-guard-dark.svg">
  <img alt="A Claude Code session. Claude runs the tests and the script returns 42,000 characters of log. context-guard cuts it to 8,000, with a note naming the saved file and an outline that puts the failing test at line 812. Claude reads lines 812 to 911 of the saved file and fixes the test." src="assets/context-guard-light.svg" width="880">
</picture>

| Case | What happens |
|---|---|
| Claude needs a result whole | It puts `context-guard:whole` anywhere in the script, for example in a comment, and the result passes uncut |
| A script reads a saved result | The result passes uncut, so reading back never cuts again |
| An agent's script reads a whole file, with `file(path).text()` or `cat`, and its result is cut | The cut result ends with a one-line hint to read a slice or search with `rg` first |
| The hook fails | The result passes as it was, and only the error's name goes to `errors.log` |

| Command | What it does |
|---|---|
| `/context-guard:report` | Shows the cuts, the characters kept out, the read-backs and the whole-file hints of the last 14 days, per day, for the main session and agents apart, and per session |

| Option | Default | What it sets |
|---|---|---|
| `cap_characters` | 8,000 | The most characters Claude reads from one result, at least 2,000 |
| `agent_cap_characters` | 4,000 | The most characters an agent reads from one result, at least 2,000 |
| `minimum_saving_characters` | 2,000 | A result is cut only when that saves at least this many characters |
| `days_kept` | 7 | Days a session's saved results stay after its last save |

- Saved results go in `plugins/data/context-guard-chanto/results` inside your Claude config folder, one folder per session.
- With `session-board` installed, a session's detail pane shows what context-guard kept out.
- Only Code Mode scripts are cut. Results of other tools pass untouched.

<br>

---

## clean-code-guard

Coding rules in a skill, and hooks that hold Claude to them.

- Before Claude first writes code in a session, the guard asks it to load the `clean-code-guard:clean-code` skill.
- After that it turns down any write that breaks a rule and names the lines.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-clean-code-guard-dark.svg">
  <img alt="clean-code-guard in numbers, over 7 days of sessions: about 420 writes turned down and fixed before they were saved. They were turned down for 267 comments that narrate the code, 141 walls of code and 32 vague names. One write can break more than one rule." src="assets/stats-clean-code-guard-light.svg" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/terminal-dark.svg">
  <img alt="A Claude Code session. Claude writes a function with the vague names data and item and a comment that repeats the code. clean-code-guard turns the write down and marks the three lines. Claude renames them, drops the comment, and the write is saved." src="assets/terminal-light.svg" width="880">
</picture>

<details>
<summary>The same in a real recorded session</summary>

<br>

![Claude saves a function with a comment that narrates the code and the names data and item. The guard turns the write down and names the lines, and Claude saves a fixed version.](assets/clean-code-guard.gif)

</details>

| Rule | Turned down on every write when |
|---|---|
| Walls of code | 12 or more statements in a row with no blank line |
| Vague names | A declaration is named `data`, `result`, `item` or similar, or ends in `Data`, `Info` or `Helper` |
| Narrating comments | A comment narrates the code, holds a TODO or excuses a shortcut, or code is commented out |
| Swallowed errors | An empty `catch` or `except` has no comment saying why |
| Long docstrings | A docstring runs past two lines of prose, counted up to its first tag, example or section header such as `Raises:` |

After Claude writes 40 or more new lines, it runs a scan that also names these, counting code lines only:

| Rule | Named by the scan when |
|---|---|
| Long functions | A function passes 50 lines (JS, TS, Python) |
| Big files | A file passes 500 lines |

- A subagent gets a short brief of the rules when it starts.
- Set the environment variable `CLEAN_CODE_GUARD` to `off` to turn it off, or to `comments` to keep only the comment checks on a write.
- `CLEAN_CODE_REVIEW_LINES` changes how many new lines ask for the scan, and `CLEAN_CODE_DENSITY=off` stops the check for too many comments in a long write.
- Agents that write no code start without it: `Explore`, `Plan`, `claude-code-guide`, `statusline-setup`, `researcher`, `ui-reviewer` and `web-fetch`.

<br>

---

## clear-replies

An output style for short replies: the work and its state first, then the answer, then what you do next. Two buttons above the prompt, **Simpler** and **More detail**, ask Claude for another version of its last reply. Claude writes it only when you press one.

- Turn it on with `/output-style clear-replies:Clear replies`, or under Output style in `/config`.
- Both save it for the current project only, in `.claude/settings.local.json`.
- For every project, add `"outputStyle": "clear-replies:Clear replies"` to `settings.json` in your Claude config folder.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-clear-replies-dark.svg">
  <img alt="clear-replies in numbers: the 1st line names the work and says how it stands. 1 line at the end says what you do next." src="assets/stats-clear-replies-light.svg" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/replies-dark.svg">
  <img alt="The same question, keep invoice amounts in cents or use decimals, answered twice side by side. The default style explains first and gives the answer in its last lines. Clear replies names the work and its state, gives the answer, then shows a small table, when to switch, what you do next, and the Simpler and More detail buttons." src="assets/replies-light.svg" width="880">
</picture>

<details>
<summary>A real screenshot</summary>

<br>

![The same question answered in the default style on the left and in Clear replies on the right. Clear replies opens with the work and its state, gives the answer with three short points and ends with what you do next. Below it are the Simpler and More detail buttons.](assets/clear-replies-comparison.png)

</details>

<br>

---

## agent-ready-docs

One docs layout for every repo, set up by Claude.

- Ask Claude to set up or tidy a repo's docs. It loads the `agent-ready-docs:project-docs` skill and follows its layout.
- A doc in `docs/` past 50 KB fills a session's context fast. After each write, a hook sends Claude back to split such a doc into a folder, with the old file as its index.
- The same hook names each paragraph or list item past three sentences that Claude just wrote in a doc or a README, so the text stays easy to skim. Quoted text in a blockquote may be longer.
- A doc that must stay whole says so with `<!-- one-file: the reason -->` in its first lines.

| Command | What it does |
|---|---|
| `/agent-ready-docs:where-are-we` | Shows every line of work in the repo in one table, with its state, its pull request and its next step |
| `/agent-ready-docs:handoff` | Saves where the work stands in the plan and prints a prompt for a fresh session. **Continue here** above the prompt box clears the chat and pastes the prompt in. **Restart here** (Rex terminal only) exits Claude and starts it again in the same pane and the handoff's folder, with the prompt pasted in. You press Enter yourself |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-agent-ready-docs-dark.svg">
  <img alt="agent-ready-docs in numbers: 1 file holds each fact, so one read finds it. 1 command shows every line of work and its next step." src="assets/stats-agent-ready-docs-light.svg" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/docs-dark.svg">
  <img alt="Claude is asked to set up the docs for a repo and loads the project-docs skill. The docs tree appears file by file, each with a short note: CLAUDE.md at the root, then docs with README.md, start-here.md, architecture.md, decisions.md, open-work.md, one dated spec and one dated plan." src="assets/docs-light.svg" width="880">
</picture>

<details>
<summary>A real screenshot</summary>

<br>

![The docs of a demo repo: CLAUDE.md at the root, and a docs folder with README.md, start-here.md, architecture.md, decisions.md, open-work.md, and one dated spec and one dated plan.](assets/docs-layout.png)

</details>

<br>

---

## session-progress

Claude reports its task and steps with the `progress` tool, and they show above the prompt.

- The current step shows how long it has run, and the right end shows how long the session has been open.
- When Claude needs an answer from you, the band says "needs you" until your next message. A question or a permission prompt shows the same way. A session that asks for nothing says "idle".
- Each agent has a bar that starts at the left. A longer bar is a longer run, and `▶` at its end means the agent still runs.

| Command | What it does |
|---|---|
| `/progress` | Lists every live session |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-session-progress-dark.svg">
  <img alt="session-progress in numbers: 1 band above the prompt shows the task and its steps. 6 step states, so a step that waits for you stands out." src="assets/stats-session-progress-light.svg" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/progress-dark.svg">
  <img alt="Claude reports a task called CSV export for invoices with five steps. As it reads, writes, edits and runs the tests, the band above the prompt fills in from 0 of 5 to 5 of 5, shows a code-reviewer agent during the review step, and ends on Done." src="assets/progress-light.svg" width="880">
</picture>

- Each session writes its steps to one file in the `session-progress` folder inside your Claude config folder.
- That folder is `CLAUDE_CONFIG_DIR` when it is set, and `.claude` in your home folder otherwise.

<br>

---

## session-board

A page at http://127.0.0.1:4790 with every running session. Sessions that need you come first, with what they ask, then the idle ones. An agent that finished, failed or was stopped stays on its session's timeline for 15 minutes.

The page reads the files that `session-progress` writes, so it shows nothing without that plugin.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-session-board-dark.svg">
  <img alt="session-board in numbers: 1 page shows every running session. 5 seconds until a change shows." src="assets/stats-session-board-light.svg" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/board-dark.svg">
  <img alt="The board page with four sessions. invoice-export moves through its steps with a coder agent. refund-rules has waited 4 minutes for an answer, gets it and starts working. search-page finishes its review and moves to Done, beside docs-cleanup, which is already done." src="assets/board-light.svg" width="880">
</picture>

<details>
<summary>A real screenshot</summary>

<br>

![The board with five sessions: one that has waited 4 minutes for an answer, one idle, one working with a coder agent and a researcher agent that is done, one in review and one done.](assets/session-board.png)

</details>

| Command | What it does |
|---|---|
| `/session-board:board` | Starts the board and prints its address |
| `/session-board:stop` | Stops it |
| `/session-board:autostart on` | Starts it with every session. Off after an install; `off` turns it off again |

- Set `BOARD_PORT` to use another port.
- Every account on the machine can read the page, which shows each session's task and step titles.

<br>

---

## Uninstall

Turn the board's auto-start off first if you turned it on. Then:

```sh
claude plugin uninstall <plugin>@chanto
claude plugin marketplace remove chanto
```

<br>

---

## Tested on

| | macOS | Ubuntu | Windows |
|---|:---:|:---:|:---:|
| Tests in CI, Node 22.18 | ✅ | ✅ | ✅ |
| Tests in CI, current Node LTS | | ✅ | |
| Plugins loaded in Claude Code | ✅ | not yet | not yet |

<details>
<summary><b>Work on the plugins</b></summary>

<br>

- The repo uses pnpm 12 and Node 22.18 or newer.
- Run `pnpm install` at the root once, then `pnpm test` and `pnpm run typecheck` in a plugin folder.
- `claude plugin validate .` at the root checks the marketplace.

</details>

<br>

---

## License

MIT, in [LICENSE](LICENSE). The two header images and the link preview image come from KanjiVG stroke paths and are under CC BY-SA 3.0, as [NOTICE](NOTICE) says.

<sub>Stroke order from <a href="https://kanjivg.tagaini.net">KanjiVG</a>, CC BY-SA 3.0.</sub>
