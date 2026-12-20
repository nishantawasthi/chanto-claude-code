# context-guard

Cuts long Code Mode script results before Claude reads them, so a session's context fills more slowly.

- A script result over 8,000 characters is cut before Claude reads it, or over 4,000 when an agent runs the script.
- The whole result is saved to a file first. The cut result keeps its start and end, with a note that names the file and outlines the cut lines, errors and test totals first. A long line shows its start and size, and a JSON result lists its keys.
- When an agent's result is cut and its script read a whole file, the cut result ends with a one-line hint to read a slice or search first.
- Claude reads back only the lines it needs.
- `/context-guard:report` shows the cuts and the characters kept out over the last 14 days, for the main session and agents apart.
- Claude Code cuts a result at about 30,000 characters on its own. context-guard cuts sooner, at a size you set, and adds the outline.

Saved results stay on your machine. They go in your Claude config folder, under `plugins/data/context-guard-chanto/results`, and are deleted 7 days after a session's last save. The plugin sends nothing over the network.

Needs Node 22.18 or newer.

## Install

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install context-guard@chanto
```

Start a new session after the install. The [main README](https://github.com/nishantawasthi/chanto-claude-code#context-guard) has pictures, every option and how to update.
