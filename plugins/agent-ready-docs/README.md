# agent-ready-docs

One docs layout for every repo, so people and Claude find each fact with one read.

- Ask Claude to set up or tidy a repo's docs. It loads the `agent-ready-docs:project-docs` skill and follows its layout, with a template for each core file: start here, architecture, decisions, open work, specs and plans.
- After each write, a hook sends Claude back to split a doc in `docs/` that grows past 50 KB, or to shorten a paragraph it wrote past three sentences in a doc or a README.
- `/agent-ready-docs:where-are-we` shows every line of work in the repo, with its pull request and next step.
- `/agent-ready-docs:handoff` saves where the work stands and prints a prompt for a fresh session. Two buttons above the prompt box then carry it over:
  - **Continue here** clears this chat and pastes the prompt into it.
  - **Continue in new tab** opens a new session with the prompt pasted in and closes this one. It shows only in the Rex terminal.

  Both leave the prompt unsent, so you can read it and press Enter yourself. The buttons hide while Claude works, and they need a Claude Code version that runs mods.

Needs Node 22.18 or newer.

## Install

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install agent-ready-docs@chanto
```

Start a new session after the install. The [main README](https://github.com/nishantawasthi/chanto-claude-code#agent-ready-docs) has pictures, every option and how to update.
