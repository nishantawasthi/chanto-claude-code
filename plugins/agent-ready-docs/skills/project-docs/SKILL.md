---
name: project-docs
description: Use when setting up a repo's docs, adding a doc, moving docs into the shared layout, or deciding where a fact belongs, such as a decision, an open work item, a spec, a plan, the architecture or what the project is for. Holds the one docs layout every repo follows and a template for each core file.
---

# Project docs

## Summary

Every repo keeps its docs at the same paths, so a fact is found with one read. Five core files sit in `docs/`, specs and plans get their own folders, and other folders appear only when a project needs them. Each file opens with a short summary for the user, and the detail for Claude follows. Copy a file from `templates/` when you add it.

## The layout

```mermaid
flowchart TD
  claude["CLAUDE.md"] --> readme["docs/README.md"]
  readme --> start["start-here.md"]
  readme --> arch["architecture.md"]
  readme --> decisions["decisions.md"]
  readme --> open["open-work.md"]
  readme --> specs["specs/"]
  readme --> plans["plans/"]
```

| Path | Read first by | Holds | Template |
|---|---|---|---|
| `CLAUDE.md` | Claude | The stack with its versions, the commands, the top-level folders, the rules only this repo has, and a pointer to `docs/README.md` | none |
| `docs/README.md` | both | The map of every file and folder in `docs/`, and which file wins when two disagree | `templates/README.md` |
| `docs/start-here.md` | the user | One page on what we build, for whom and why, the words to learn, and what is not settled | `templates/start-here.md` |
| `docs/architecture.md` | Claude | How the parts of the stack fit together, the code below the top-level folders, how data moves, and where the schema and contracts live in code | `templates/architecture.md` |
| `docs/decisions.md` | both | Dated entries, newest first: the choice, the options, who decided and the files it touches | `templates/decisions.md` |
| `docs/open-work.md` | both | Next up in groups, later, polish, annoyances, and open questions with our pick | `templates/open-work.md` |
| `docs/specs/YYYY-MM-DD-topic.md` | both | One design from a design talk | `templates/spec.md` |
| `docs/plans/YYYY-MM-DD-topic.md` | Claude | One build plan, with its Progress section | `templates/plan.md` |

Every repo gets the five core files. `specs/` and `plans/` appear with the first spec or plan. A spec comes from the design talk with the user and a plan from the spec they approved.

File names are plain words, with a date in front only for specs, plans and other dated records. Folders hold a kind of fact, and each file serves both readers, so nothing is written twice.

## Folders that appear on first need

| Folder | Add it when |
|---|---|
| `deployment/` | The project runs somewhere besides the developer's own machine |
| `reference/` | The project reads or replaces an outside system, and the facts about that system need a home |
| `design/` | The project has screens: its look, its design system and the rules for its UI |
| `history/` | Research or an audit is finished and kept as it was |
| `sources/` | Someone sends files, kept exactly as received and never edited |
| `decisions/` | One choice is too large for an entry in `decisions.md`, and its entry links to the file. Also the day files once `decisions.md` passes 50 KB |
| `open-work/` | `open-work.md` passes 50 KB: one file per Next up group, plus `later.md` and `polish.md` |

Never create one of these folders before there is content for it, and never leave an empty file as a placeholder. A project that needs another kind of folder adds it to its `docs/README.md` with what it holds.

## The shape of every file

A file starts with its `# Title`. Specs and plans then carry a `Status:` line with one of draft, approved, building, done, or replaced by a link to what replaced them. Next comes `## Summary`, at most five lines or one small table, written for the user. The detail for Claude follows under its own headings, as long as it needs to be.

A paragraph or list item holds at most three sentences, so people can skim it. Longer text becomes shorter paragraphs or a list. Text quoted word for word goes in a blockquote, which has no limit.

A doc in `docs/` stays under about 50 KB, so a session can read it without filling its context. The section "A doc past about 50 KB" says how a bigger one splits.

Specs and plans never move once written. When one is finished or replaced, its `Status:` line changes and the file stays where it is, so old links keep working. The one exception is the move onto this layout: specs and plans moved from an older layout get a `Status:` line only, with no `## Summary`.

## A doc past about 50 KB

A session reads a whole doc to find one fact, so a big doc fills its context fast. When a doc in `docs/` passes about 50 KB, it splits into a folder of the same name beside it, and the doc itself becomes the index: its Summary, whatever every reader needs, and one short line with a link for each part. Old links to the doc keep working, because its path stays.

- Split along the doc's own sections. `decisions.md` splits into one file per day, `decisions/YYYY-MM-DD.md`, and its index lists each day with its topics. `open-work.md` splits into one file per Next up group, plus `open-work/later.md` and `open-work/polish.md`. Its index keeps the Summary, the Blockers, each group's heading with its `Taken` line, and one line per item with its W label.
- The split may rewrite the text shorter: words may change, facts may not. Before the old text goes, check that every label, date, number, amount, path, name and term of each old section is in its new file, by a script and by a reviewer reading old and new side by side.
- A doc that must stay one file, such as one a page is built from, says so in its first five lines: `<!-- one-file: the reason -->`.
- `sources/` and `history/` are records kept as they were, so the limit skips them.

## What the hook checks

After every write and edit, the plugin's hook sends Claude back when a doc breaks one of two rules:

- **Size:** a Markdown file under `docs/` past 50 KB, without the marker.
- **Paragraphs:** a paragraph or list item past three sentences, in a doc or in any `README.md`. It names only what the write added or changed, so old text never blocks other work.

It skips `sources/` and `history/`. `node <plugin folder>/hooks/check-docs.ts --scan docs README.md` lists every place that breaks a rule, old text included, and exits with 1 when it finds one.

## Public repos

A public repo keeps its docs somewhere private. Plans, open work and decisions are written for the team, and anything pushed to a public repo stays readable in its history. The path stays `docs/`, so the rest of this layout holds, and the public repo's `.gitignore` lists `/docs`. Pick the place that fits:

| Where the docs live | How `docs/` reaches them | What it costs |
|---|---|---|
| A private companion repo, such as `<repo>-docs` | Clone it into `docs/` | One more repo to commit and push |
| A folder in a private repo you already have | Make `docs/` a link to that folder | Windows makes folder links only with Developer Mode on |
| This machine only | Keep `docs/` as a plain ignored folder | No backup and no history |

Docs are committed wherever they live, apart from the code's pull request. A worktree of the public repo has no `docs/`, so a session reads and changes the docs in the main checkout.

## Open work in groups

`open-work.md` holds groups of items under "Next up". A group is the items that touch the same area, such as one screen, one app or one set of files. One session reads those files once, builds the whole group in one worktree, and gets one review and one CI run for all of it. The whole file is in priority order, top first: the groups in "Next up", the items inside a group, and the items under "Later" and "Polish". A session takes the first group that no session has taken, whole, without weighing what comes next, because that judgement was made once, when each item was placed at its rank. The user can move anything. A done item is deleted, never struck through: git keeps its text, and the file stays short.

A session claims its group before it starts, so two sessions never build the same thing. It pulls `main`, writes `Taken: <branch>, <date>` on the line under the group's heading, and pushes that line before it makes its worktree. A session skips every group with a `Taken` line. The line leaves with the group's items when its pull request merges. When a taken branch has had no new commit for two days, the session asks the user before it takes the group over. Who builds what lives only in these lines, never in the Summary, because every session edits the file and lines that change often clash when two sessions push.

Each item has a permanent label, W and a number such as W123, taken from the next free one when it is added. The label is a name that other docs, plans and commits point at, never a rank, so items are never renumbered and a deleted item's label is never reused. The position in the file is the rank. Inside `open-work.md` an item is written `#### W123. Title`, its line in a group `- Title (W123): ...`, and other docs call it "open work W123". Once `open-work.md` has split, an item is written `## W123. Title` in its group's file, and the index holds its line `- W123. Title`.

- A new item joins the group whose area it touches, at its rank inside it. When there is no group to join, it waits in Later until there is about a day of related work, which then becomes a group at the rank of its most urgent item.
- A group that changes code holds at least about a day of work, because each group costs one session, one review and one full CI run. A small item never makes a group alone: it joins the nearest group by area, even a loosely related one, and the group title names what it bundles. A group with no code change, such as plans or a review, needs no CI run and may stay small.
- A group holds at most about two days of work. Past that it splits into two groups for the same area, each at least about a day.
- An item that turns out blocked moves to Later until it is unblocked. One that turns out big becomes a group of its own, so the rest of its group can still ship.

## Which file wins

Each repo's `docs/README.md` lists its own order. These hold in every repo unless that list says otherwise.

- About what the code does today, the code wins, and the doc that disagrees is fixed in the same change.
- About a choice, the newest entry in `decisions.md` wins over an older spec or plan. When code ends up different from its plan, the plan is corrected in the same change.
- Files in `sources/` are never edited. A doc that disagrees with one says so and gives the reason.

## Where other rules live

- Writing rules for docs, when you keep any, are in the global CLAUDE.md.
- Coding rules are in the `clean-code-guard:clean-code` skill when that plugin is installed, or in the global CLAUDE.md. Habits only one repo has go in that repo's `CLAUDE.md`.
- The schema stays in code. `architecture.md` says where it lives and what the data means.

## Commands that use this layout

- `/agent-ready-docs:where-are-we` shows every lane of the repo in one table, from the plans, the open-work doc, the pull requests and the worktrees. It changes nothing.
- `/agent-ready-docs:handoff` saves where the work stands in the plan's Progress section and prints a prompt to paste into a fresh session.

## Setting up or moving a repo's docs

1. Read the repo's `CLAUDE.md` and every file in `docs/` first, and list where each fact sits today.
2. Move existing files with `git mv`, so their history follows them. Merge two files that hold the same kind of fact into the one the layout names.
3. Fix every link to a moved path in the same commit, including links from notes and from other repos. Search for each old path with `rg -n` until nothing is found.
4. Add the core files that are missing, from the templates, and fill each one only with facts the repo, its history or the user already gave. Leave a heading out when there is nothing true to put under it.
5. Point the repo's `CLAUDE.md` at `docs/README.md`, and make the README's map list every file.
