# README images

## Summary

The images in this folder show each plugin at work in a demo project. The tapes in `tapes/` record the terminal ones with [vhs](https://github.com/charmbracelet/vhs). The animated SVGs are drawn by hand, each in a light and a dark version. Remake an image after a change that alters what it shows.

| Image | Made with |
|---|---|
| `clean-code-guard.gif` | `tapes/clean-code-guard.tape`, then cropped |
| `clear-replies-comparison.png` | `tapes/reply-default.tape` and `tapes/reply-clear.tape`, cropped and joined |
| `docs-layout.png` | `tapes/docs-layout.tape` |
| `session-board.png` | A browser screenshot of the board with five made-up sessions |
| `header-light.svg`, `header-dark.svg` | Hand-written SVG with CSS animation. The ちゃんと stroke paths come from KanjiVG, CC BY-SA 3.0, credited in the file and in the README |
| `social-preview.svg`, `social-preview.png` | The image GitHub shows when someone shares a link to the repo. The PNG is a 1280x640 Chrome screenshot of the SVG, uploaded by hand in the repo settings. The strokes come from KanjiVG, as in the header |
| `terminal-light.svg`, `terminal-dark.svg` | Hand-written SVG with CSS animation of a staged session, looping every 18 seconds |
| `replies-*.svg`, `docs-*.svg`, `progress-*.svg`, `board-*.svg` | Hand-written SVG with CSS animation of a staged demo, each looping every 15 to 19 seconds. The board page has no light theme, so only the window frame changes in the light version |
| `context-guard-light.svg`, `context-guard-dark.svg` | Hand-written SVG with CSS animation of a staged session that plays once and stops on its last frame |
| `context-guard-clip-*.gif` | One HTML page with light and dark colours, captured frame by frame in Chrome and joined with ffmpeg. The test output and the cut result come from a real run of the plugin on a demo project, and the page shortens the result to fit |
| `stats-*.svg` | Hand-written SVG cards of each plugin's numbers, taken from its code. Update a card when its plugin changes one of them. The numbers on the `context-guard` cards come from one user's log of 2026-12-18 to 2026-12-28 |

## The demo folder

Recording needs vhs, ImageMagick and, for the docs tree, eza. The tapes read one environment variable, `CHANTO_DEMO`, the folder that holds the demo. Set it up once:

1. `demo-config/`: a Claude config folder for the demo. Its `settings.json` enables the five plugins from `chanto`, adds the marketplace from this checkout with `"source": "directory"`, sets `"theme": "dark"`, and allows `mcp__session-progress__progress`. Log in once with `CLAUDE_CONFIG_DIR="$CHANTO_DEMO/demo-config" claude`, then set `lspRecommendationDisabled` to `true` in its `.claude.json` so no pop-up covers the recording.
2. `invoice-app/`: a git repo with a `package.json` and `src/invoices.ts`, which holds an `Invoice` type with `amountCents` and an `unpaidInvoices` function.
3. `tree-demo/invoice-app/`: the same app with the docs layout from `agent-ready-docs`: `CLAUDE.md`, and `docs/` with the five core files, one spec and one plan.
4. `style-default.json` with `{"outputStyle":"default"}`, and `style-clear.json` with `{"outputStyle":"clear-replies:Clear replies"}`.

The demo config keeps the real home folder, because Claude Code keeps its login there.

## Record

Run each tape from the `tapes/` folder, as `CHANTO_DEMO=<demo folder> vhs clean-code-guard.tape`. Each one writes its screenshots and a GIF next to it. Never run `vhs publish`, which uploads the GIF.

Before you commit an image, check that it shows no plan name, no time zone other than UTC, no usage warning and no path from your machine. The crops below remove the Claude Code header and the status lines for that reason.

## Crop and join

The commands use ImageMagick. `#1e1f29` is the Dracula background.

- `clean-code-guard.gif`: `magick guard.gif -coalesce -crop 1300x730+0+135 +repage \( +clone -set delay 400 \) +swap +delete -layers Optimize clean-code-guard.gif`. The last frame holds for 4 seconds.
- `clear-replies-comparison.png`: crop each answer below the header, label it "Default style" or "Clear replies" in Menlo 28 in `#bd93f9`, and join the two with a 4 pixel `#44475a` line between them, `magick default.png line.png clear.png +append -strip`.

## The board

Write five session files into `session-progress/` inside a scratch config folder, with `heartbeatAtMs` set to the current time:

- invoice-export: working, a coder agent for 7 minutes and a researcher agent that completed 9 minutes ago after 12 minutes
- refund-rules: `needsYou` set 4 minutes ago
- signup-form: its last turn answered 12 minutes ago, with a step still open
- search-page: in review, a code-reviewer agent for 3 minutes
- docs-cleanup: done

Start the board with `CLAUDE_CONFIG_DIR=<scratch config> BOARD_PORT=4795 node plugins/session-board/launcher/ensure-board.ts` and screenshot it in a 1512 pixel wide window with the browser's time zone set to UTC.

Crop to the sessions and save with `-strip`. Stop the board afterwards.
