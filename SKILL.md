---
name: clean-code
description: Use when writing, editing, or reviewing code in any language, before the first line. Also when names are generic or cryptic (data, res, result, item, tmp, *Data, *Helper), code arrives as a wall with no blank lines, comments narrate what the code already says, if-blocks nest deeply, expressions are dense, or a Write/Edit was rejected by the clean-code hook or a clean-code scan was requested.
---

# Clean Code

Readable code needs no narration. Every rule below has a ceiling: over-applied, each one produces the unreadable code it was meant to prevent.

## Reply shape

Code was asked for: the reply is the code, with prose only as the output style and ponytail allow. No lead-in, no design notes, no restated diff. An explanation that was asked for is the deliverable, in full.

## Precedence

Correctness beats style. The file's existing convention beats these rules for names and structure; a module that already says `res` in twelve handlers stays consistent, so rename all twelve or none. Apply these rules to code you write or change, and improve nearby code the task leads you through when a better name or shape is clear. Those improvements go in a commit of their own, apart from the task's change.

Comments are the exception. Every comment inside a function, class, or block you change is in scope, old or new. Banners, changelog notes, step markers, placeholders, and commented-out code are in scope anywhere in a file you edit. They are never load-bearing, and "it sits between functions" does not protect them. Other comments in code you do not touch stay.

Ponytail governs what gets built: scope, abstractions, dependencies, files. It does not govern how the code reads. Blank lines between paragraphs, exact names, named conditions, named rule literals, and a function extracted because a paragraph had a name are never "more code". Shortest diff is counted in statements and concepts, not in lines.

## Names state what the value is

A name answers "what is this?" in the reader's language, not the compiler's: `monthlyRevenueTotal`, `unprocessedTransactions`, `isEligibleForRefund`, `hoursUntilSessionExpiry`.

Derive every name, do not reach for one:

1. Say in one plain sentence what the value holds, or what the function does for its caller.
2. Keep the nouns and the verb of that sentence. Drop articles, and drop what the type, scope, or container already says.
3. Booleans are assertions (`is`, `has`, `can`, `should`). Collections are plural nouns. Functions are verb plus object. Counts and durations carry the unit: `retryCount`, `timeoutMs`, `hoursUntilExpiry`.
4. Read the call site aloud. If the reader needs the definition to understand it, go back to 1.

Long is fine. Redundant is not:

- `activeUserAccountData` becomes `activeUserAccount`. The value is an account; `Data` says nothing.
- `userList: User[]` becomes `users`. The type carries plurality.
- `class UserService { getUserById() }` becomes `findById`. The class carries `User`.
- `MINIMUM_PRIOR_REFUND_ATTEMPTS_TO_BLOCK` becomes `MAX_REFUND_ATTEMPTS`. The threshold's job is obvious at the comparison.

Never append `Data`, `Info`, `Object`, `Value`, `Wrapper`, `Manager`, `Helper`, `Utils`; never lead with `do`, `handle`, `process`, except React event handlers where `handleClick` is the file's convention.

Names that describe shape instead of content are wrong at any length: `data`, `temp`, `tmp`, `val`, `res`, `result`, `obj`, `arr`, `item`, `thing`, `stuff`, `helper`, `foo`, `info`. Swapping in another shape word (`payload`, `value`, `output`, `entry`) is the same mistake. When an outside signature imposes one, keep the required identifier and rename at the boundary: `const { data: subscriberRows } = useQuery(...)`.

Functions read as verbs; a function named as a noun should have been a value. `i` is fine in a bare index loop of three lines or fewer.

Every literal that encodes a rule gets a name: `MAX_REFUND_ATTEMPTS`, `MILLISECONDS_PER_DAY`, `FREE_TIER_SEAT_LIMIT`. A bare `2`, `86_400_000`, or `'vip'` sitting in a condition is a business rule nobody can find, grep, or change. Identity and boundary values (`0`, `1`, `''`) stay literal.

One concept, one word. If it is `fetchUser` here it is not `getUser` there and `retrieveUser` in the third place.

## Guard, then work

Order every function the same way: reject bad input, gather what you need, do the one thing, return.

Every guard exits with something the caller can act on: a meaningful value, a typed error, a throw. A bare `return` or an unexplained `return null` is a silent failure, worse than the nesting it replaced.

Every guard exit names the reason that actually fired. Never reuse a neighbouring error code because it is close enough: a missing delivery date reported as an expired refund window is a lie nobody can debug. A new failure mode gets a new case.

Nesting ceiling: two levels inside a function body. A third means extract a function.

## One function, one job

A function does one thing, at one level of abstraction. It is doing more than one when you need the word "and" to describe it, when it contains paragraphs you could give names to, when it runs past roughly thirty lines, or when its parameter list passes four. Split it.

No boolean parameter that selects behaviour. `renderInvoice(order, true, false)` is unreadable at the call site: two functions, or one named options object.

Conditions read positively. Prefer `if (isEligible)` to `if (!isNotEligible)`; invert the name rather than stacking negations.

## Code reads in paragraphs

A function body is a sequence of paragraphs. A paragraph is 1 to 6 statements that together do one nameable thing. One blank line between paragraphs, none inside one.

Where the blank line goes:

- Between the phases: guards, gathering, the one thing, the return.
- Before a control-flow block (`if`, `for`, `while`, `switch`, `try`) that follows other statements, and after its closing brace when more statements follow. Consecutive guard clauses at the top of a function are one paragraph.
- Before the final `return` when more than one statement precedes it.
- Between a group of declarations and the first statement that uses them.
- Between top-level declarations. Imports grouped: external, internal, relative.

```ts
export async function closeMonth(orgId: string): Promise<MonthSummary> {
  const org = await orgs.findById(orgId)
  if (!org) throw new OrgNotFoundError(orgId)
  if (org.isSuspended) throw new OrgSuspendedError(orgId)

  const openInvoices = await invoices.listOpen(orgId)
  const totalCents = sumBy(openInvoices, invoice => invoice.amountCents)
  const taxCents = Math.round(totalCents * org.taxRate)

  await ledger.close(orgId, { totalCents, taxCents })
  await mailer.sendMonthlyStatement(org.billingEmail, { totalCents, taxCents })

  return { invoiceCount: openInvoices.length, totalCents, taxCents }
}
```

Four paragraphs: reject input, total the month, record and notify, return. The same lines with the blank lines removed are the wall the hook denies.

A paragraph past 6 statements, or 12 statements with no blank line, means a missing break or a missing function. If you can name the paragraph, it may be a function with that name.

Never a blank line as the first or last line of a block, never two in a row inside a function, never one after every statement.

## Extract what has a name

Pull a subexpression out when the name you would give it tells the reader something the expression does not: a business rule, a unit, a threshold, a regex's purpose.

```ts
const isWithinFreeCancellationWindow = hoursSinceBooking < FREE_CANCELLATION_HOURS
```

Do not extract mechanically. A named constant consumed by the very next line, and nothing else, is three lines doing the work of one:

```ts
const hasTooManyAttempts = order.priorRefundAttempts >= MAX_REFUND_ATTEMPTS
if (hasTooManyAttempts) return denied('too_many_attempts')                  // worse
if (order.priorRefundAttempts >= MAX_REFUND_ATTEMPTS) return denied('too_many_attempts')   // better
```

Extract meaning, not lines. Ten single-use constants in a row is the wall this rule exists to prevent. If the expression is already obvious (`user.email`, `items.length > 0`), inline it. If the best name you have is `isValid`, `check`, or `flag`, you do not understand it yet.

## A comment is one of six things

Every comment in code you write or touch is exactly one of these, or it is deleted:

1. **Why**: a business or legal constraint, a non-obvious tradeoff, a decision that looks wrong but is not. `// EU VAT threshold is per calendar year, not rolling 12 months`
2. **Workaround** for a named external bug, with the link. `// Safari 17 drops the Set-Cookie header on 302, see webkit.org/b/12345`
3. **Reference** to a spec, RFC, ticket, or design doc that the code implements.
4. **Tool directive**: `eslint-disable`, `@ts-expect-error`, `noqa`, `type: ignore`, `pragma`, shebang, license header.
5. **`ponytail:` marker** naming a deliberate shortcut, its ceiling, and the upgrade path.
6. **Contract docstring** on a public symbol, stating only what the signature cannot: units, invariants, what it throws, side effects, ordering guarantees, one example for a non-obvious input. A docstring that restates the name and parameters is not a contract; delete it.

The test for a surviving comment: would a competent reader be wrong or surprised without it? If they would merely be slower, the fix is a better name or a smaller function, not a comment.

Everything else goes, whether you wrote it or found it:

- Narration of what the line does: `// fetch the user`, `// loop through items`
- Explanation of how the code works: `// exponential backoff: each retry waits twice as long` is a function named `backoffDelayMs(attempt)`
- Changelog: `// added timeout`, `// refactored`, `// updated per review`
- Section banners, file-path headers, `// ==== helpers ====`
- Step markers: `// Step 1`, `// 2.`
- Placeholders: `// ... rest of code`, `// existing code here`
- `TODO`/`FIXME` with no owner or ticket
- Commented-out code
- Docstrings that restate the signature

An old comment in code you are changing follows the same list. When you cannot tell whether it is load-bearing (it names a bug, a ticket, a person, a date, a constraint you do not recognise), it stays.

## Python and Django

Every rule above holds in `snake_case`: `monthly_revenue_total`, `is_eligible_for_refund`, `timeout_seconds`, `MAX_REFUND_ATTEMPTS`. The banned suffixes read `_data`, `_info`, `_object`, `_helper`, `_utils`.

Type hints carry what the name would otherwise have to: `customers: list[Customer]`, not `customer_list`; `school: School | None`, not `school_or_none`.

Django and DRF impose some names. Keep each one exactly where the framework's signature puts it, and nowhere else:

- Method parameters: `validated_data` in a serializer's `create` and `update`; `obj` in `has_object_permission`, admin methods, and `get_<field>` serializer methods; `data` in `to_internal_value`.
- Overridden methods: `get_context_data`, `get_object`, `setUpTestData`.
- A class that extends a Manager keeps the suffix: `class CustomerManager(models.Manager)`.

The hook allows those and nothing else. A local is yours to name, so rename at the boundary when the body does more than pass the value on: `contract_fields = validated_data`, `submitted_fields = super().clean()`. A local called `data`, `obj`, `result`, `cleaned_data`, or `validated_data` is still denied. In `validate`, use DRF's own parameter name, `attrs`.

```python
def create(self, validated_data):
    contract_fields = validated_data
    school = contract_fields.pop("school")
    if school.is_closed:
        raise serializers.ValidationError({"school": "This school no longer accepts contracts."})

    contract = Contract.objects.create(school=school, **contract_fields)
    notify_school_of_new_contract(contract)

    return contract
```

A docstring follows the comment whitelist. Write one only for a contract the signature cannot state: units, what it raises, side effects, ordering. No `Args:` and `Returns:` block that repeats the type hints, and no docstring on a view, serializer, or model method only because it is public.

A pytest name states the behaviour: `test_refund_is_denied_after_three_attempts`, not `test_refund_2`. A fixture is a noun for what it provides: `closed_school`, not `setup_data`.

Migrations are generated. Leave them as Django wrote them; the hooks skip `migrations/`.

## Hooks

In the main session, code writes are denied until this skill has been invoked with the Skill tool, and again after compaction. A subagent that received the brief at its start is activated by it. Any other subagent is asked once in its own scope.

A PreToolUse hook denies writes with slop comments, ownerless TODOs, commented-out code, shape names in declarations, or 12 statements with no blank line, and names the lines. A denial means fix the code: rename, add the paragraph break, extract, or delete the comment. Never reword or reshape to slip past the pattern.

After 40 or more new code lines, the first stop is blocked once and asks for a scan: `node ~/.claude/hooks/clean-code-guard.js --scan <files>` runs the same checks as the write guard. Fix the lines it names, then stop.

## Red flags, stop and fix

- More than six statements with no blank line: find the paragraph break
- A name you could reuse for any other value (`data`, `result`, `item`): say what it holds
- About to write a comment explaining how something works: extract and name instead
- A name that would need a comment: rename it
- A third level of nesting: extract a function
- A guard with a bare `return`: decide what the caller gets
- Reusing an existing error reason for a new failure mode: add the case
- A literal encoding a business rule: name it
- A function you would describe using "and": split it
- A boolean parameter that selects behaviour: split the function
- A constant used only by the next line: inline it
- A blank line after every statement: collapse to paragraphs
- The hook denied a write and you are rephrasing to pass: fix the code instead
- Deleting an old comment that names a bug, ticket, or person: leave it
- Renaming things in a file you were not asked to touch: stop

## Rationalizations

| Excuse | Reality |
|---|---|
| "Blank lines make the diff longer" / "Ponytail says one line" | Ponytail governs scope, not layout. A paragraph break costs nothing and saves the reader a parse. |
| "`result` is obvious, it is what the function returns" | The caller reads `result` and learns nothing. Name what it holds. |
| "`item` is fine inside a `.map`" | The array has a name; the element is its singular. `invoices.map(invoice => ...)`. |
| "I will clean up names once it works" | The hook denies the write now, and the review pass costs more later. Name it now. |
| "The comment adds useful context" | If it states what the code does, the code should have stated it. |
| "A junior dev needs this explained" | Name it: `backoffDelayMs(attempt)`. Names never go stale the way a comment does. |
| "There is a comment budget for non-obvious decisions" | There is no budget. Each comment passes the six-kinds test alone or is deleted. |
| "A short docstring is standard practice" | A docstring restating the signature is noise with a convention behind it. Keep the contract, drop the echo. |
| "I'll leave a TODO so nobody forgets" | Without an owner or ticket nobody will see it again. File the ticket, reference it, or do the work. |
| "Commented-out code might be needed later" | Git keeps it. Delete it. |
| "This existing comment might matter" | Narration, changelog, banners, and placeholders never matter. Anything naming a bug, ticket, or constraint stays. |
| "`data` is clear from the surrounding context" | Context is the reader's memory, and it is empty. Name it. |
| "This failure is close enough to that one" | Close-enough reasons produce wrong messages and undebuggable logs. Add the case. |
| "The name is getting long, I'll abbreviate" | Long and exact beats short and ambiguous. Cut redundant words, not meaning. |
| "The repo uses bad names, I'll fix them here" | Half-renamed is worse than consistently bad. All, or none, and only when asked. |

## Not applicable

Generated files, migrations, vendored code, minified bundles, and fixtures where `expected`, `actual`, or `sut` are the convention.
