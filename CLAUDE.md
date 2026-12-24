# chanto-claude-code

Claude Code plugins in one marketplace, `chanto`. `README.md` is the install guide for users. The project docs live in the private repo `chanto-docs`, cloned into `docs/`, and `docs/README.md` is their map.

## Stack

Claude Code plugins: skills, hooks, an output style and the mod API. TypeScript run directly by Node 22.18 or newer, the first version that strips types without a flag, with erasable syntax only and `.ts` import extensions. pnpm 12, pinned in the root `package.json`, with one workspace over the plugins and the board page. Svelte and Vite for the session board page. GitHub Actions on macOS, Ubuntu and Windows with Node 22.18, and on Ubuntu with the current LTS.

## Top-level folders

The folders below these are in `docs/architecture.md`.

- `.claude-plugin/`: `marketplace.json`, the list of plugins
- `plugins/`: one folder per plugin, each with its own `.claude-plugin/plugin.json`
- `scripts/`: what the plugins' typechecks share; nothing in it is installed
- `assets/`: the README images and the vhs tapes that record them
- `docs/`: the project docs, a clone of the private `chanto-docs` repo that this repo ignores
- `.github/workflows/`: CI

## Commands

- At the root: `pnpm install` installs every plugin's tools.
- In a plugin folder that has a `package.json`: `pnpm test`, `pnpm run typecheck`.
- At the root: `claude plugin validate .` checks the marketplace.

## Rules

- Each plugin installs and works alone. A plugin never imports a file from another plugin's folder, because an install copies only its own folder.
- A plugin with code has a `package.json` with a `test` script, and a `typecheck` script when there is something to check. The one lockfile is the root `pnpm-lock.yaml`: no lockfile goes in a plugin folder, because a plugin install runs a dependency install when it finds one there. A package whose install script must run is listed under `allowBuilds` in `pnpm-workspace.yaml`. CI runs the scripts in that folder on every system, so give the plugin its own step in the `plugins` job of `.github/workflows/ci.yml`.
- Each plugin folder has a `README.md` of at least 40 words, because the Anthropic plugin directory takes a plugin only with one. The `marketplace` job in CI checks it.
- Raise a plugin's `version` in its `plugin.json` with every change to it, or users keep the old version.
- Nothing starts by itself after an install. A background process starts from a command, and auto-start is an option the user turns on.
- No personal data in any file: no names of people or companies, no home folder paths, no machine names. Paths come from `CLAUDE_CONFIG_DIR`, `HOME`, `USERPROFILE`, `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}`.
- Code runs on macOS, Linux and Windows: build paths with `path.join`, keep shell-only syntax out of package scripts, and spawn background processes with `windowsHide`.
- The board's built page in `plugins/session-board/dist/` is committed and rebuilt with every page change, because an install runs no build.
- Changes reach `main` through a pull request, merged once CI passes on every job.
- Each merge to `main` that changes a plugin gets a GitHub Release, with the next `vX.Y.Z` tag on the merge commit. Its notes name each plugin that changed, its new version and what changed, and end with how to get it. The notes are the change record, so there is no CHANGELOG.
- Docs are committed in `chanto-docs`, not in a pull request here. A worktree has no `docs/` folder, so read and change the docs in the main checkout.
- Docs: plain sentences, no em or en dashes, arrows or curly quotes, Mermaid for diagrams.
