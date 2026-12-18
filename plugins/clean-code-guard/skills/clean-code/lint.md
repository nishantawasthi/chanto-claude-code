# Lint rules for the clean-code rules

A rule that a linter, a type checker or the hook can check is checked by it, and the config is where the rule is enforced. This table lists the check for each rule in the skill. Each repo turns these on in its own config, in the change that first touches that config, and then fixes or lists the code that breaks them.

Names are for oxlint 1.9x (the same names work in ESLint with its TypeScript and React plugins) and ruff 0.17. A rule marked preview needs ruff's `preview = true`.

| Rule in the skill | TypeScript and JavaScript | Python | The hook |
|---|---|---|---|
| Types are strict, set in the file | `"strict": true` in every `tsconfig`; TypeScript 7 turns it on by default, so the line only states it | `strict = true` under `[tool.mypy]` | |
| No `any` | `typescript/no-explicit-any` | `ANN401` with `allow-star-arg-any = true`, because `**kwargs: Any` is the signature Django gives signal receivers; mypy `disallow_any_explicit = true` once the code has no other `Any` | |
| An ignore states its reason | `typescript/ban-ts-comment` with `"ts-expect-error": "allow-with-description"` | `PGH003` (an ignore names its error code) | |
| No unchecked cast | `typescript/no-unsafe-type-assertion` (needs type-aware linting) | mypy `warn_redundant_casts` (in `strict`) | |
| Nesting ceiling of two levels in a function | `eslint/max-depth` at 3 | `PLR1702` (preview), `C901` | |
| At most four parameters | `eslint/max-params` at 4 | `PLR0913` with `max-args = 4` | |
| No boolean parameter that selects behaviour | | `FBT001`, `FBT002`; a signature a framework sets, such as the `created` and `raw` of a Django signal receiver, takes a `noqa` with that reason | |
| A function past 50 lines is split | `eslint/max-lines-per-function` at 50, skipping blank lines and comments | `PLR0915` (50 statements) | `--scan` |
| A file past 500 lines is split | `eslint/max-lines` at 500, skipping blank lines and comments | | `--scan` |
| No nested ternary | `eslint/no-nested-ternary` | | |
| No empty error handler without a why | `eslint/no-empty` | `S110`, `BLE001` | yes |
| A literal that encodes a rule has a name | none: `no-magic-numbers` flags every number, mostly font weights, grid columns and spacing, which are not rules, so review checks it | `PLR2004`, which flags only numbers in comparisons; tests left out | |
| No commented-out code | | `ERA001` | yes |
| A TODO has an owner and a ticket | | `TD002`, `TD003` | yes |
| No unused code | `knip` for files, exports and dependencies | `F401`, `F841`, `ARG001`; a parameter a framework passes by keyword, such as `sender` of a signal receiver, takes a `noqa` with that reason | |
| Effect dependencies are complete | `react/exhaustive-deps` | | |
| Hooks are called the same way every render | `react/rules-of-hooks` | | |
| Names, comments, docstrings, paragraphs | | | yes |

A rule the table leaves without a check stays in the skill as prose until a tool can check it. When you add a rule to the skill that a tool can check, add its row here in the same change.
