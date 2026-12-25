# session-progress

Shows the current task and its steps in a band above the Claude Code prompt.

- Claude reports its task and steps with the `progress` tool as it works.
- Each step has one of six states, and the current one shows how long it has run.
- The right end says "working", "idle", "stopped" or "needs you", and how long the session has been open. "Needs you" stays until your next message.
- Each agent has a bar, and a longer bar is a longer run.
- `/progress` lists every live session.
- Each session writes its steps to one file in the `session-progress` folder inside your Claude config folder. The `session-board` plugin reads those files.

Needs Node 22.18 or newer.

## Install

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install session-progress@chanto
```

Start a new session after the install. The [main README](https://github.com/nishantawasthi/chanto-claude-code#session-progress) has pictures, every option and how to update.
