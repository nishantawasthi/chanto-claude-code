# Checks for the clean-code rules

Each rule in the skill, `tests.md` and `data.md` is checked by the hook, a linter or the type checker, or by nothing, and this file says which. The config is where a checked rule is enforced. A repo turns on a missing check in a commit of its own, in the first change that touches that config or breaks that rule, and lists the code the check flags in the open-work doc.

Two configs in `configs/` beside this file hold every linter and type checker setting named here, ready to copy: `oxlintrc.json` (as `.oxlintrc.json`, with the `oxlint` and `oxlint-tsgolint` packages) and `ruff-and-mypy.toml` (into `pyproject.toml`). `strict` in each `tsconfig` and `knip` are set up apart from them. A new repo copies the whole file. An existing repo turns the rules on one by one, each with the code it flags fixed or listed in the open-work doc.

Names are for oxlint 1.98 (the same names work in ESLint with its TypeScript, React and Vitest plugins) and ruff 0.17. A rule marked preview needs ruff's `preview = true`. The vitest rules need oxlint's `vitest` plugin, or `jest/` with the same names for Jest.

## Checked by a linter or the type checker

| Rule | TypeScript and JavaScript | Python | The hook |
|---|---|---|---|
| Types are strict, set in the file | `"strict": true` in every `tsconfig`; TypeScript 7 turns it on by default, so the line only states it | `strict = true` under `[tool.mypy]` | |
| No `any` | `typescript/no-explicit-any` | `ANN401` with `allow-star-arg-any = true`, because `**kwargs: Any` is the signature Django gives signal receivers; mypy `disallow_any_explicit = true`, which flags `**kwargs: Any` too, so an existing repo turns it on last | |
| An ignore states its reason | `typescript/ban-ts-comment` with `"ts-expect-error": "allow-with-description"` | `PGH003` (an ignore names its error code) | |
| No unchecked cast | `typescript/no-unsafe-type-assertion` (needs type-aware linting) | mypy `warn_redundant_casts` (in `strict`) | |
| Nesting ceiling of two levels in a function | `eslint/max-depth` at 3 | `PLR1702` (preview), `C901` | |
| At most four parameters | `eslint/max-params` at 4 | `PLR0913` with `max-args = 4` | |
| No boolean parameter that selects behaviour | | `FBT001`, `FBT002`; a signature a framework sets, such as the `created` and `raw` of a Django signal receiver, takes a `noqa` with that reason | |
| Conditions read positively | `eslint/no-negated-condition` | `SIM201`, `SIM202`, `SIM208` | |
| A function past 50 lines is split | `eslint/max-lines-per-function` at 50, skipping blank lines and comments | `PLR0915` (50 statements) | `--scan` |
| A file past 500 lines is split | `eslint/max-lines` at 500, skipping blank lines and comments | | `--scan` |
| Every case of a value is named | `typescript/switch-exhaustiveness-check` for each `switch` (needs type-aware linting); where the repo has `ts-pattern`, its `.exhaustive()` fails the typecheck on a missing case | `assert_never` fails mypy on a missing case; mypy `enable_error_code = ["exhaustive-match"]` for a `match` without it | |
| No nested ternary | `eslint/no-nested-ternary` | | |
| No empty error handler without a why | `eslint/no-empty` | `S110`, `BLE001` | yes |
| A literal that encodes a rule has a name | none: `no-magic-numbers` flags every number, mostly font weights, grid columns and spacing, which are not rules, so review checks it | `PLR2004`, which flags only numbers in comparisons; tests left out | |
| No commented-out code | | `ERA001` | yes |
| No TODO, FIXME, HACK or XXX in code | `eslint/no-warning-comments` with the terms `todo`, `fixme`, `hack` and `xxx` | `FIX001` to `FIX004` | yes |
| No unused code | `knip` for files, exports and dependencies | `F401`, `F841`, `ARG001`; a parameter a framework passes by keyword, such as `sender` of a signal receiver, takes a `noqa` with that reason | |
| Effect dependencies are complete | `react/exhaustive-deps` | | |
| Hooks are called the same way every render | `react/rules-of-hooks` | | |
| Never skip a test or commit a focused one | `vitest/no-disabled-tests`, `vitest/no-focused-tests` | | |

## Checked by the hook alone

The hook checks these on every write, and `--scan` checks them on files already written.

| Rule | What the hook denies |
|---|---|
| Names state what the value is | a shape name, such as `data` or `result`, or a `Data`, `Info`, `Object`, `Wrapper`, `Manager`, `Helper` or `Utils` suffix, in a declaration |
| Code reads in paragraphs | 12 statements with no blank line |
| A comment is one of four things | narration, changelog notes, banners, step markers, placeholders, any TODO, FIXME, HACK or XXX, a note that excuses a shortcut (such as for now, quick fix, temporary fix, until we fix, until we upgrade or good enough; a workaround for a bug in outside code may say it is temporary when it carries its upstream link), commented-out code, and an ordinary comment past one line, unless the second line is only a link to an outside bug report |
| Links to specs, tickets and docs leave comments | a `docs/<file>` path, a `.md` name after see, per, in or from or in parentheses with a date or section, a link to a ticket or doc tool, or a link to an issue or pull request of the file's own repo; a tracker link in a comment that names a workaround or an upstream bug stays |
| A docstring is one sentence of contract | more than two lines of prose, a Python `Args:` or `Returns:` section, a JSDoc `{Type}` in a TypeScript file |
| `useEffect` lives in a named hook and never sends a request | `useEffect` or `useLayoutEffect` outside a function named `use...`, and a request inside an effect |
| A yes or no fact is a boolean | a Django `choices` list or Choices class, or a SQL `ENUM` or `IN`, whose only values are a yes and no pair, such as `yes` and `no` or `はい` and `いいえ`; test files and lists, unions and constants in script code pass |
| A test name states the behaviour | a pytest name that is only a counting word and number, such as `test_case_2`, or that copies another test's name with a number, such as `test_refund_2` beside `test_refund`; a test title such as `test 1` or `case2`; a number that is a value, as in `test_exit_code_1`, `describe('S3')` or `it('returns 404')`, passes |
| No real waiting in tests | a sleep, a timer wait or Playwright's `waitForTimeout` in a test file |
| No query in a loop | a `.objects` query inside a loop or comprehension, and a `save()` or `delete()` there in a file that shows Django; keep a per-row `save()` that signals or a custom `save()` need, with a one-line comment saying why |
| Count and check in the database | `len()` of a queryset, and `if X.objects.filter(...):` without `.exists()` |
| One value, many cases | a new chain of `if` and `else if` or `elif` with three or more branches that all compare the same value with constants; a chain where one branch tests anything else passes, and so does a Python chain on bare names such as `SENT`, because `case SENT:` matches every value |

## Checked by nothing

These stay as prose, because no tool can tell a break from a fair use. Review catches them.

| Rule | Why no tool checks it |
|---|---|
| Business first, names after the use case | it needs to know the business |
| Booleans read as assertions | many imposed names, such as `disabled`, `open` and `checked`, are booleans |
| No `Value` suffix, no `do`, `handle` or `process` prefix | React and the DOM impose `defaultValue`, `handleClick` and their kin |
| One concept, one word | it needs to know that `fetchUser` and `getUser` mean the same |
| Guards name the reason that fired | it needs to know which reason fired |
| One function, one job | the size checks catch only the far end |
| Reuse before writing, one home per job | it needs to know what else the repo has |
| A why comment is true and needed | the hook checks the length and the kind, never the truth |
| Logs carry no personal data | names and email addresses look like any other string |
| Mock only what leaves the process | a mock of our own code looks like any other mock |
| Indexes follow a measured query | only `EXPLAIN` on real volume can say |
| Dates, money, codes and statuses have one form | each repo names its own formatter and types |

When you add a rule to the skill that a tool can check, add its row here and its setting in `configs/` in the same change.
