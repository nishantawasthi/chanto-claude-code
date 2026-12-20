# clear-replies

An output style for Claude Code: short replies in plain words that lead with the answer and end with next actions.

- The first lines hold the answer, before any explanation.
- Long replies are easy to skim: headers, short paragraphs and a small table or sketch where one helps.
- Every reply ends with a short list of what you do next and what Claude does next.

Turn it on with `/output-style clear-replies:Clear replies`, or under Output style in `/config`. Both save it for the current project. For every project, add `"outputStyle": "clear-replies:Clear replies"` to `settings.json` in your Claude config folder.

## Install

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install clear-replies@chanto
```

Start a new session after the install. The [main README](https://github.com/nishantawasthi/chanto-claude-code#clear-replies) has pictures, every option and how to update.
