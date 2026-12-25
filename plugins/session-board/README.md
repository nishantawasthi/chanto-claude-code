# session-board

A local web page at http://127.0.0.1:4790 with the progress of every running Claude Code session.

- Sessions that need you come first, with what they ask, then the idle ones.
- Every session shows how long it has been open, and its current step shows how long it has run. A session that went quiet counts up to the last time it was heard.
- A session started before `session-progress` 1.2.0 shows no open time until you restart it.
- An agent that finished, failed or was stopped stays on its session's timeline for 15 minutes, with a mark for how it ended.
- It reads the files that the `session-progress` plugin writes, so install that plugin too.
- `/session-board:board` starts the board and prints its address. `/session-board:stop` stops it.
- Nothing starts by itself. `/session-board:autostart on` starts the board with every session, and `off` turns that off again.
- Set `BOARD_PORT` to use another port.
- Every account on the machine can read the page, which shows each session's task and step titles.

Needs Node 22.18 or newer.

## Install

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install session-board@chanto
```

Start a new session after the install. The [main README](https://github.com/nishantawasthi/chanto-claude-code#session-board) has pictures, every option and how to update.
