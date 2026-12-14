# chanto

Claude Code plugins for careful, plain work. *Chanto* (ちゃんと) is Japanese for "properly, the way it should be done".

| Plugin | What it does |
|---|---|
| `clean-code-guard` | A coding rules skill, with hooks that stop vague names, comments that narrate the code, walls of code with no blank lines, and swallowed errors before Claude writes them |
| `clear-replies` | An output style: short replies in plain words that lead with the answer and end with next actions |
| `agent-ready-docs` | One docs layout for every repo, with a template for each file, so people and agents find each fact in one read |
| `session-progress` | Shows the current task and its steps above the prompt, and writes them to one file per session |
| `session-board` | A local web page with the progress of every running session. It needs `session-progress` |

Each plugin installs on its own. None of them starts anything in the background after an install.

These steps are written so that a person or their Claude can follow them. If you are Claude helping someone install, ask which plugins they want, check Node first, then run the terminal commands below.

## What you need

- [Claude Code](https://code.claude.com/docs/en/setup).
- git.
- Node.js 22.18 or newer, for `clean-code-guard`, `session-progress` and `session-board`. The current LTS release works. `clear-replies` and `agent-ready-docs` need no Node.

Install Node:

- macOS: `brew install node`, or the installer from [nodejs.org](https://nodejs.org).
- Windows: `winget install OpenJS.NodeJS.LTS`, or the installer from nodejs.org. Open a new terminal afterwards so it finds `node`.
- Linux: the version in your package manager is often older than 22.18. Use the binaries from nodejs.org or a version manager such as [fnm](https://github.com/Schniz/fnm).

Check it with `node --version`. It should print `v22.18.0` or higher. On an older Node the plugins with code fail to load with `ERR_UNKNOWN_FILE_EXTENSION` and the `clean-code-guard` checks are off, so update Node.

## Install

The steps are the same on macOS, Windows and Linux. Add the marketplace once, then install the plugins you want. In a terminal:

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install clean-code-guard@chanto
claude plugin install clear-replies@chanto
claude plugin install agent-ready-docs@chanto
claude plugin install session-progress@chanto
claude plugin install session-board@chanto
```

To stay on one release, add the marketplace with its tag, as `claude plugin marketplace add nishantawasthi/chanto-claude-code#v1.0.0`. Without a tag you get the newest commit on `main`.

Inside a Claude Code session the same commands work with a slash: `/plugin marketplace add nishantawasthi/chanto-claude-code`, then `/plugin install clean-code-guard@chanto`. Start a new session afterwards so the plugins load.

### Updates

Claude Code updates plugins by itself only from Anthropic's own marketplaces, so new chanto releases do not arrive on their own. To turn that on, run `/plugin`, open the Marketplaces tab, pick `chanto` and turn on auto-update. To update by hand, run `/plugin marketplace update chanto`. Either way, the new versions load in the next session.

## Use each plugin

### clean-code-guard

Its hooks work from the first session. Before Claude writes code for the first time in a session, the guard asks it to load the rules with the `clean-code-guard:clean-code` skill. After that, it turns down any write that breaks a rule and says which lines did.

![Claude saves a function with a comment that narrates the code and the names data and item. The guard turns the write down and names the lines, and Claude saves a fixed version.](assets/clean-code-guard.gif)

A subagent gets a short brief of the rules when it starts. Agents that write no code start without it: `Explore`, `Plan`, `claude-code-guide`, `statusline-setup`, `researcher`, `ui-reviewer` and `web-fetch`.

### clear-replies

Run `/output-style clear-replies:Clear replies`, or pick `clear-replies:Clear replies` under Output style in `/config`. Both save the choice for the current project, in `.claude/settings.local.json`. To use it in every project, add `"outputStyle": "clear-replies:Clear replies"` to `settings.json` in your Claude config folder.

![The same question answered in the default style on the left and in Clear replies on the right. Clear replies opens with the answer, compares the two options in a table and ends with next actions.](assets/clear-replies-comparison.png)

### agent-ready-docs

Ask Claude to set up or tidy a repo's docs. It loads the `agent-ready-docs:project-docs` skill and follows its layout.

![The docs of a demo repo: CLAUDE.md at the root, and a docs folder with README.md, start-here.md, architecture.md, decisions.md, open-work.md, and one dated spec and one dated plan.](assets/docs-layout.png)

### session-progress

Claude reports its task and steps with the `progress` tool, and they show above the prompt. `/progress` lists every live session. Each session writes its steps to a file in `session-progress` inside your Claude config folder: `CLAUDE_CONFIG_DIR` when it is set, and `.claude` in your home folder otherwise.

![Claude reports a task with five steps. The band above the prompt shows the task name, two of five steps done and the step in progress.](assets/session-progress-band.png)

### session-board

The board shows nothing without `session-progress`, because it reads the files that plugin writes.

![The board with four sessions: one working with a coder agent, one waiting for an answer to a question, one in review and one done.](assets/session-board.png)

- Start it with `/session-board:board`. It prints the address, which is http://127.0.0.1:4790 unless you set `BOARD_PORT`.
- Stop it with `/session-board:stop`.
- To start it with every session, run `/session-board:autostart on`. `/session-board:autostart off` turns that off again. It is off after an install.
- Every account on the machine can read the board page, which shows each session's task and step titles.

## Update

```sh
claude plugin marketplace update chanto
claude plugin update <plugin>@chanto
```

## Uninstall

Turn the board's auto-start off first if you turned it on. Then:

```sh
claude plugin uninstall <plugin>@chanto
claude plugin marketplace remove chanto
```

## Tested on

CI runs every plugin's tests on macOS, Ubuntu and Windows, with Node 22.18 and the current LTS. Claude Code itself loading these plugins has been tried on macOS only.

## Work on the plugins

The repo uses pnpm 12 and Node 22.18 or newer. Run `pnpm install` at the root once, then `pnpm test` and `pnpm run typecheck` in a plugin folder. `claude plugin validate .` at the root checks the marketplace.

## License

MIT
