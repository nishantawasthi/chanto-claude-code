# chanto-claude-code

Claude Code plugins in one marketplace, `chanto`. `README.md` is the install guide for users, and `docs/README.md` is the map of the docs.

## Stack

Claude Code plugins: skills, hooks, an output style and the mod API. Node 22.18 or newer, the first version that runs TypeScript without a flag. Svelte and Vite for the session board page. GitHub Actions on macOS, Ubuntu and Windows, with Node 22.18 and the current LTS.

## Top-level folders

The folders below these are in `docs/architecture.md`.

- `.claude-plugin/`: `marketplace.json`, the list of plugins
- `plugins/`: one folder per plugin, each with its own `.claude-plugin/plugin.json`
- `docs/`: the project docs
- `.github/workflows/`: CI

## Commands

- In a plugin folder that has a `package.json`: `npm ci`, `npm test`, `npm run typecheck`.
- At the root: `claude plugin validate .` checks the marketplace.

## Rules

- Each plugin installs and works alone. A plugin never imports a file from another plugin's folder, because an install copies only its own folder.
- A plugin with code has a `package.json` with a `test` script, a `typecheck` script when there is something to check, and a committed `package-lock.json`. CI runs them in that folder on every system, so add the plugin to the matrix in `.github/workflows/ci.yml`.
- Raise a plugin's `version` in its `plugin.json` with every change to it, or users keep the old version.
- Nothing starts by itself after an install. A background process starts from a command, and auto-start is an option the user turns on.
- No personal data in any file: no names of people or companies, no home folder paths, no machine names. Paths come from `CLAUDE_CONFIG_DIR`, `HOME`, `USERPROFILE`, `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}`.
- Code runs on macOS, Linux and Windows: build paths with `path.join`, keep shell-only syntax out of npm scripts, and spawn background processes with `windowsHide`.
- The board's built page in `plugins/session-board/dist/` is committed and rebuilt with every page change, because an install runs no build.
- Changes reach `main` through a pull request, merged once CI passes on every job.
- Docs: plain sentences, no em or en dashes, arrows or curly quotes, Mermaid for diagrams.
