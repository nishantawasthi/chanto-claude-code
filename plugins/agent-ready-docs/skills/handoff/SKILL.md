---
name: handoff
description: End a session cleanly and hand the work to a fresh one. Updates the plan's Progress section, lists the worktrees to clean up, and prints a prompt ready to paste into the next session. Use when the context grows large, at the end of a step, or when the user asks for a handoff.
disable-model-invocation: true
---

# Hand off to a fresh session

The user wants to end this session and carry the work into a new one. The next session knows nothing of this one, so everything it needs must be in the repo or in the prompt. The docs follow the layout of the `project-docs` skill: plans in `docs/plans/` with a Progress section, and open work in `docs/open-work.md`. Where the repo's `docs/README.md` names other paths, use those.

## Steps

1. Find the work: the repo, the branch, the plan and the open-work doc. Run `git status --short` and `git log --oneline -5` in each worktree this session used.
2. Commit work in progress on its task branch, with a message that says so. Do not use `git stash`: every worktree of a repo shares one stash list, so another session can pop it.
3. Update the plan's Progress section on the feature branch: the branch, the head commit, the pull request if any, what is done, what is half done, and the next step. Put new open items in the open-work doc. Commit both where the repo keeps its docs.
4. List the worktrees with `git worktree list`. For each, say whether it can go now (merged, nothing uncommitted) or must stay, and why. Remove none without the user's yes.
5. Print the prompt below, filled in, as the only code block of your last message. Keep the word `handoff` after the opening backticks, and put the absolute path of the folder the next session works in after it: the worktree of the branch, or the repo. The plugin reads that block and shows buttons above the prompt box. **Continue here** clears this chat and pastes the prompt in, and **Restart here** exits Claude and starts it again in that folder, in the same pane, with the prompt pasted in.

## The prompt

```handoff <absolute folder path>
Continue <lane or task> in <repo path>.
Read first: <the plan path>, its Progress section, then <the open-work doc path>.
State: branch <branch> at <short commit>, <pull request or "no pull request yet">.
Done: <one line>.
Half done: <one line, or "nothing">.
Next step: <the one next step, and who takes it when the work is split between agents>.
Open questions: <list, each with a recommended answer, or "none">.
Worktrees to keep: <paths, or "none">.
```

## Rules

- Keep the prompt short. Point to files instead of copying them.
- Write only facts you checked in this session: commits, paths and states.
