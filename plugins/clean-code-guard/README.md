# clean-code-guard

Coding rules in a skill, with hooks that hold Claude to them.

- Before Claude first writes code in a session, the guard asks it to load the `clean-code-guard:clean-code` skill.
- After that, it turns down any write that breaks a rule a tool can check, and names the lines:
  - names: vague names such as `data` or `result`
  - comments: comments that narrate the code or run past one line, links to tickets and docs, TODOs, notes that excuse a shortcut, commented-out code, long docstrings or ones that repeat the types
  - code: walls of code with no blank line, an empty `catch` with no reason, `useEffect` outside a named hook or with a request in it, a yes or no stored as text in a Django choice list or SQL, a new chain of three or more `if` and `else if` branches on one value
  - tests and queries: sleeps and numbered names in tests, Django queries in a loop
- After a large change, Claude runs a scan that also names functions past 50 lines and files past 500.
- Subagents that write code get a short brief of the rules when they start.
- `skills/clean-code/configs/` has an oxlint config and a ruff and mypy config to copy into a repo.

The `CLEAN_CODE_GUARD` environment variable turns it down or off:

| Value | What still runs |
|---|---|
| not set | Everything above |
| `comments` | On a write, only the checks for comments that narrate the code, TODOs, notes that excuse a shortcut and commented-out code. The brief and the scan stay on |
| `off` | Nothing |

Two more variables change one part each:

| Variable | What it does |
|---|---|
| `CLEAN_CODE_REVIEW_LINES` | How many new lines ask for the scan: a whole number above 0, and 40 when not set |
| `CLEAN_CODE_DENSITY` | `off` stops the check for too many comments in a long write |

Set any of them for every session under `env` in `settings.json` in your Claude config folder. For one session, a macOS or Linux shell takes `CLEAN_CODE_GUARD=off claude`. A file over 1 MB is not checked, and the guard says so.

Needs Node 22.18 or newer.

## Install

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install clean-code-guard@chanto
```

Start a new session after the install. The [main README](https://github.com/nishantawasthi/chanto-claude-code#clean-code-guard) has pictures, every option and how to update.
