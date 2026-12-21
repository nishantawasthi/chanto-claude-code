---
name: where-are-we
description: Show where every lane of the current repo stands, in one table, from the plans, the open-work doc, the open pull requests and the worktrees. Use when the user asks where things stand, what is running, what comes next, what is left or pending, whether a goal, page or item is done, or "did we finish this week's goal".
---

# Where are we

The user wants one look at every lane of this repo: what it is, where it stands and what comes next. A lane is one line of work with its own branch and plan. Arguments, if any, name the repo or the lanes to show.

## Gather

Run these together. Change nothing.

- `git worktree list` and, in each worktree, `git status --short` (count the lines) and `git log -1 --format='%h %cr %s'`.
- The open pull requests, when the repo is on GitHub and `gh` is installed: `gh pr list --state open --json number,title,headRefName,isDraft,updatedAt`. Otherwise skip them and say so under the table.
- The Progress section of each plan in `docs/plans/` (or the folder the repo's `docs/README.md` names) whose branch is still open. Search for the heading instead of reading whole plans.
- The "Next up" section of `docs/open-work.md`, with the `Taken` line of each group.

## Show

One table, one row per lane or open branch:

| Lane | State | Pull request | Next step | Worktree |
|---|---|---|---|---|

- State is one of: ✅ done, 🔨 building, 🔍 in review, 🔧 fixing, ⏳ waiting on the user, 💤 idle. Idle means no commit in the last day and nothing running for it in this session.
- Next step comes from the plan's Progress section. When the plan and git disagree, say so in the row.
- Under the table: the first two groups of "Next up" that no session has taken, the worktrees that can go (merged and clean), and any question waiting on the user.
