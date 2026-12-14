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
| [`agent-ready-docs`](#agent-ready-docs) | One docs layout for every repo, so people and agents find each fact in one read | no |
| [`session-progress`](#session-progress) | Shows the current task and its steps above the prompt | yes |
| [`session-board`](#session-board) | A local web page with the progress of every running session | yes |

Each plugin installs on its own, and none starts anything in the background after an install.

> [!TIP]
> These steps are written so that a person or their Claude can follow them. If you are Claude helping someone install, ask which plugins they want, check Node first, then run the commands below.

<br>

---

## Install

### 1. Check what you need

- [Claude Code](https://code.claude.com/docs/en/setup) and git.
- Node.js 22.18 or newer for the three plugins marked above. The current LTS release works.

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

A skill with coding rules, and hooks that enforce them. Before Claude first writes code in a session, the guard asks it to load the `clean-code-guard:clean-code` skill. After that it turns down any write that breaks a rule and names the lines.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/terminal-dark.svg">
  <img alt="A Claude Code session. Claude writes a function with the vague names data and item and a comment that repeats the code. clean-code-guard turns the write down and marks the three lines. Claude renames them, drops the comment, and the write is saved." src="assets/terminal-light.svg" width="880">
</picture>

<details>
<summary>The same in a recorded session</summary>

<br>

![Claude saves a function with a comment that narrates the code and the names data and item. The guard turns the write down and names the lines, and Claude saves a fixed version.](assets/clean-code-guard.gif)

</details>

| Rule | Turned down on every write when |
|---|---|
| Walls of code | 12 or more statements in a row with no blank line |
| Vague names | A declaration is named `data`, `result`, `item` or similar, or ends in `Data`, `Info` or `Helper` |
| Narrating comments | A comment narrates the code, a TODO has no owner, or code is commented out |
| Swallowed errors | An empty `catch` or `except` has no comment saying why |

After Claude writes 40 or more new lines, it runs a scan that also names these, counting code lines only:

| Rule | Named by the scan when |
|---|---|
| Long functions | A function passes 50 lines (JS, TS, Python) |
| Big files | A file passes 500 lines |

A subagent gets a short brief of the rules when it starts. Agents that write no code start without it: `Explore`, `Plan`, `claude-code-guide`, `statusline-setup`, `researcher`, `ui-reviewer` and `web-fetch`.

<br>

---

## clear-replies

An output style. Turn it on with `/output-style clear-replies:Clear replies`, or under Output style in `/config`. Both save it for the current project in `.claude/settings.local.json`. For every project, add `"outputStyle": "clear-replies:Clear replies"` to `settings.json` in your Claude config folder.

![The same question answered in the default style on the left and in Clear replies on the right. Clear replies opens with the answer, compares the two options in a table and ends with next actions.](assets/clear-replies-comparison.png)

<br>

---

## agent-ready-docs

Ask Claude to set up or tidy a repo's docs. It loads the `agent-ready-docs:project-docs` skill and follows its layout.

![The docs of a demo repo: CLAUDE.md at the root, and a docs folder with README.md, start-here.md, architecture.md, decisions.md, open-work.md, and one dated spec and one dated plan.](assets/docs-layout.png)

<br>

---

## session-progress

Claude reports its task and steps with the `progress` tool, and they show above the prompt. `/progress` lists every live session.

![Claude reports a task with five steps. The band above the prompt shows the task name, two of five steps done and the step in progress.](assets/session-progress-band.png)

Each session writes its steps to one file in the `session-progress` folder inside your Claude config folder: `CLAUDE_CONFIG_DIR` when it is set, and `.claude` in your home folder otherwise.

<br>

---

## session-board

A page at http://127.0.0.1:4790 with every running session. It reads the files that `session-progress` writes, so it shows nothing without that plugin.

![The board with four sessions: one working with a coder agent, one waiting for an answer to a question, one in review and one done.](assets/session-board.png)

| Command | What it does |
|---|---|
| `/session-board:board` | Starts the board and prints its address |
| `/session-board:stop` | Stops it |
| `/session-board:autostart on` | Starts it with every session. Off after an install; `off` turns it off again |

Set `BOARD_PORT` to use another port. Every account on the machine can read the page, which shows each session's task and step titles.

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

The repo uses pnpm 12 and Node 22.18 or newer. Run `pnpm install` at the root once, then `pnpm test` and `pnpm run typecheck` in a plugin folder. `claude plugin validate .` at the root checks the marketplace.

</details>

<br>

---

## License

MIT, except the two header images, `assets/header-dark.svg` and `assets/header-light.svg`. Their stroke paths come from KanjiVG, so they are shared under CC BY-SA 3.0.

<sub>Stroke order from <a href="https://kanjivg.tagaini.net">KanjiVG</a>, CC BY-SA 3.0.</sub>
