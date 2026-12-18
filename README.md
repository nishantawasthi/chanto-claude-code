<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/header-dark.svg">
  <img alt="The word ちゃんと written stroke by stroke on four practice-sheet squares, with small red stroke numbers, then a red flower circle that a teacher gives for good work. Beside it: chanto, Claude Code plugins for careful, plain work. Below it: chanto means properly, the way it should be done." src="assets/header-light.svg" width="880">
</picture>

[![CI](https://github.com/nishantawasthi/chanto-claude-code/actions/workflows/ci.yml/badge.svg)](https://github.com/nishantawasthi/chanto-claude-code/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/nishantawasthi/chanto-claude-code)](https://github.com/nishantawasthi/chanto-claude-code/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](#license)

| Plugin | What it does | Needs Node |
|---|---|:---:|
| [`clean-code-guard`](#clean-code-guard) | Stops vague names, comments that narrate the code, walls of code and swallowed errors before Claude writes them | yes |
| [`clear-replies`](#clear-replies) | Short replies in plain words that lead with the answer and end with next actions | no |
| [`agent-ready-docs`](#agent-ready-docs) | One docs layout for every repo, so people and agents find each fact in one read, and commands that show where work stands and hand it to a fresh session | yes |
| [`session-progress`](#session-progress) | Shows the current task and its steps above the prompt | yes |
| [`session-board`](#session-board) | A local web page with the progress of every running session | yes |
| [`context-guard`](#context-guard) | Cuts long script results before Claude reads them, so the context fills more slowly, and saves each one whole | yes |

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
claude plugin install clean-code-guard@chanto
claude plugin install clear-replies@chanto
claude plugin install agent-ready-docs@chanto
claude plugin install session-progress@chanto
claude plugin install session-board@chanto
claude plugin install context-guard@chanto
```

Inside a Claude Code session, the same commands work with a slash, as `/plugin install clean-code-guard@chanto`.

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

## clean-code-guard

Coding rules in a skill, and hooks that hold Claude to them.

- Before Claude first writes code in a session, the guard asks it to load the `clean-code-guard:clean-code` skill.
- After that it turns down any write that breaks a rule and names the lines.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-clean-code-guard-dark.svg">
  <img alt="clean-code-guard in numbers: 12 statements in a row make a wall. 50 code lines at most in one function. 500 code lines at most in one file. After 40 new lines, Claude runs a scan." src="assets/stats-clean-code-guard-light.svg" width="880">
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
| Narrating comments | A comment narrates the code, a TODO has no owner, or code is commented out |
| Swallowed errors | An empty `catch` or `except` has no comment saying why |
| Long docstrings | A docstring runs past two lines of prose, counted up to its first tag, example or section header such as `Raises:` |

After Claude writes 40 or more new lines, it runs a scan that also names these, counting code lines only:

| Rule | Named by the scan when |
|---|---|
| Long functions | A function passes 50 lines (JS, TS, Python) |
| Big files | A file passes 500 lines |

- A subagent gets a short brief of the rules when it starts.
- Agents that write no code start without it: `Explore`, `Plan`, `claude-code-guide`, `statusline-setup`, `researcher`, `ui-reviewer` and `web-fetch`.

<br>

---

## clear-replies

An output style for short replies that lead with the answer.

- Turn it on with `/output-style clear-replies:Clear replies`, or under Output style in `/config`.
- Both save it for the current project only, in `.claude/settings.local.json`.
- For every project, add `"outputStyle": "clear-replies:Clear replies"` to `settings.json` in your Claude config folder.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-clear-replies-dark.svg">
  <img alt="clear-replies in numbers: 1 to 3 sentences in each paragraph. 5 status emojis, from done to waiting. After about 150k tokens it suggests a fresh session. 0 lines after Next actions." src="assets/stats-clear-replies-light.svg" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/replies-dark.svg">
  <img alt="The same question, keep invoice amounts in cents or use decimals, answered twice side by side. The default style explains first and gives the answer in its last lines. Clear replies gives the answer on its first line, then a small table, when to switch, and next actions." src="assets/replies-light.svg" width="880">
</picture>

<details>
<summary>A real screenshot</summary>

<br>

![The same question answered in the default style on the left and in Clear replies on the right. Clear replies opens with the answer, compares the two options in a table and ends with next actions.](assets/clear-replies-comparison.png)

</details>

<br>

---

## agent-ready-docs

One docs layout for every repo, set up by Claude.

- Ask Claude to set up or tidy a repo's docs. It loads the `agent-ready-docs:project-docs` skill and follows its layout.
- A doc in `docs/` past 50 KB fills a session's context fast. After each write, a hook sends Claude back to split such a doc into a folder, with the old file as its index.
- A doc that must stay whole says so with `<!-- one-file: the reason -->` in its first lines.

| Command | What it does |
|---|---|
| `/agent-ready-docs:where-are-we` | Shows every line of work in the repo in one table, with its state, its pull request and its next step |
| `/agent-ready-docs:handoff` | Saves where the work stands in the plan and prints a prompt to paste into a fresh session |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-agent-ready-docs-dark.svg">
  <img alt="agent-ready-docs in numbers: 5 core files in docs in every repo. 7 templates to copy when a file is added. 6 more folders, made only on first need. 5 lines at most in each file's Summary." src="assets/stats-agent-ready-docs-light.svg" width="880">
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

| Command | What it does |
|---|---|
| `/progress` | Lists every live session |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-session-progress-dark.svg">
  <img alt="session-progress in numbers: 6 step states, from waiting to blocked. 1 file per session in your config folder. The band stays 60 seconds after the task is done. A silent session's file is deleted after 10 minutes." src="assets/stats-session-progress-light.svg" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/progress-dark.svg">
  <img alt="Claude reports a task called CSV export for invoices with five steps. As it reads, writes, edits and runs the tests, the band above the prompt fills in from 0 of 5 to 5 of 5, shows a code-reviewer agent during the review step, and ends on Done." src="assets/progress-light.svg" width="880">
</picture>

<details>
<summary>A real screenshot</summary>

<br>

![Claude reports a task with five steps. The band above the prompt shows the task name, two of five steps done and the step in progress.](assets/session-progress-band.png)

</details>

- Each session writes its steps to one file in the `session-progress` folder inside your Claude config folder.
- That folder is `CLAUDE_CONFIG_DIR` when it is set, and `.claude` in your home folder otherwise.

<br>

---

## session-board

A page at http://127.0.0.1:4790 with every running session. It reads the files that `session-progress` writes, so it shows nothing without that plugin.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-session-board-dark.svg">
  <img alt="session-board in numbers: port 4790 on 127.0.0.1, or set BOARD_PORT. 5 seconds between rereads, and changes show at once. After 2 minutes of silence a session counts as gone quiet. After 10 minutes the board hides it." src="assets/stats-session-board-light.svg" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/board-dark.svg">
  <img alt="The board page with four sessions. invoice-export moves through its steps with a coder agent. refund-rules waits for an answer, gets it and starts working. search-page finishes its review and moves to Done, beside docs-cleanup, which is already done." src="assets/board-light.svg" width="880">
</picture>

<details>
<summary>A real screenshot</summary>

<br>

![The board with four sessions: one working with a coder agent, one waiting for an answer to a question, one in review and one done.](assets/session-board.png)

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

## context-guard

Cuts large Code Mode script results before Claude reads them, so one long log cannot fill the context window.

- A script result over 8,000 characters is cut before Claude reads it.
- The whole result is saved to a file first.
- The cut result keeps its start and its end. A note between them names the file and outlines the cut lines: errors and test totals first, then headings and file paths, each with its line number.
- Claude reads back only the lines it needs.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/stats-context-guard-dark.svg">
  <img alt="context-guard in numbers: 8,000 characters at most in a script result Claude reads. A result is cut only when that saves 2,000 characters or more. Saved results stay 7 days. The report covers the last 14 days." src="assets/stats-context-guard-light.svg" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/context-guard-dark.svg">
  <img alt="A Claude Code session. Claude runs the tests and the script returns 42,000 characters of log. context-guard cuts it to 8,000, with a note naming the saved file and an outline that puts the failing test at line 812. Claude reads lines 812 to 911 of the saved file and fixes the test." src="assets/context-guard-light.svg" width="880">
</picture>

| Case | What happens |
|---|---|
| Claude needs a result whole | It puts `context-guard:whole` anywhere in the script, for example in a comment, and the result passes uncut |
| A script reads a saved result | The result passes uncut, so reading back never cuts again |
| The hook fails | The result passes as it was, and only the error's name goes to `errors.log` |

| Command | What it does |
|---|---|
| `/context-guard:report` | Shows the cuts, the characters kept out and the read-backs of the last 14 days, per day and per session |

| Option | Default | What it sets |
|---|---|---|
| `cap_characters` | 8,000 | The most characters Claude reads from one result, at least 2,000 |
| `minimum_saving_characters` | 2,000 | A result is cut only when that saves at least this many characters |
| `days_kept` | 7 | Days a session's saved results stay after its last save |

- Saved results go in `plugins/data/context-guard-chanto/results` inside your Claude config folder, one folder per session.
- With `session-board` installed, a session's detail pane shows what context-guard kept out.
- Only Code Mode scripts are cut. Results of other tools pass untouched.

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

MIT, in [LICENSE](LICENSE). The two header images come from KanjiVG stroke paths and are under CC BY-SA 3.0, as [NOTICE](NOTICE) says.

<sub>Stroke order from <a href="https://kanjivg.tagaini.net">KanjiVG</a>, CC BY-SA 3.0.</sub>
