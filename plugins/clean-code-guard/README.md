# clean-code-guard

Coding rules in a skill, with hooks that hold Claude to them.

- Before Claude first writes code in a session, the guard asks it to load the `clean-code-guard:clean-code` skill.
- After that, it turns down any write with vague names such as `data` or `result`, comments that narrate the code, ownerless TODOs, commented-out code, long docstrings, walls of code with no blank line, or an empty `catch` with no reason. The denial names the lines.
- After a large change, Claude runs a scan that also names functions past 50 lines and files past 500.
- Subagents that write code get a short brief of the rules when they start.

Needs Node 22.18 or newer.

## Install

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install clean-code-guard@chanto
```

Start a new session after the install. The [main README](https://github.com/nishantawasthi/chanto-claude-code#clean-code-guard) has pictures, every option and how to update.
