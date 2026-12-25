# clear-replies

Short replies for Claude Code that you can read at a glance, and two buttons for when you want more.

- The first line names the work and says how it stands: done, your turn, blocked or working.
- The answer comes next, and the last line says what you do.
- Failures, risks and open questions are never cut to save words.
- **Simpler** and **More detail** sit above the prompt after each reply. Claude writes the other version only when you press one, so a longer answer costs tokens only when you want it.

Turn the style on with `/output-style clear-replies:Clear replies`, or under Output style in `/config`. Both save it for the current project.

For every project, add `"outputStyle": "clear-replies:Clear replies"` to `settings.json` in your Claude config folder. The buttons work with any style.

## Install

```sh
claude plugin marketplace add nishantawasthi/chanto-claude-code
claude plugin install clear-replies@chanto
```

Start a new session after the install. The [main README](https://github.com/nishantawasthi/chanto-claude-code#clear-replies) has pictures, every option and how to update.

## Change the style

`evals/` holds ten questions and the checks each reply must pass: its length, its shape and the facts it may not drop. Four of them come from real sessions where a reply was hard to follow, rebuilt with invented details.

Run them in this folder after `pnpm install` at the root of the repo:

```sh
pnpm run eval
pnpm run eval --case catches-the-user-up --ablation none
```

The first command asks every question three times with the style and three times without it, 60 replies in all. That uses your Claude plan or API credit, so CI does not run it. The second asks one question with the style only.
