# Tests

Every test costs run time on each CI run and upkeep each time the code changes, so each one must earn its place. The number of tests follows the number of business rules.

## What gets a test

- Each business rule: a unit test for each outcome that matters, failures included. Any logic that is not trivial, such as a branch, a loop, a parser, money or permissions, gets at least one.
- Each endpoint: one integration test through HTTP against the test database, for the success and the main failure.
- Each screen: one test that renders it and checks what the user sees and can do, including its loading, empty and error states. Logic outside components gets unit tests.
- Each flow: one end-to-end test of its main path.
- Each list endpoint: a test that counts its queries, as `data.md` says.

A bug fix starts with a test that fails because of the bug. For a new business rule, write the failing test first too.

## What gets no test

- Getters, setters, constants and plain wiring.
- What the framework or a library already guarantees.
- What the typechecker already proves.
- A private function on its own. Test it through the public way in.

## How to write one

Test the behaviour through the public way in. Mock only what leaves the process, such as the network, the clock or a third party, and never our own code. A test that breaks during a refactor while the behaviour stays the same is a bad test.

The name states the behaviour: `test_refund_is_denied_after_three_attempts`, not `test_refund_2`. The hook denies a numbered name.

Cases of one rule go in one table of cases, with `pytest.mark.parametrize` or `test.each`. Different rules stay separate tests, so a failure names the rule that broke.

No real waiting. Control the clock instead of sleeping, with fake timers or a fixed clock. The hook denies a sleep, a timer wait and Playwright's `waitForTimeout` in a test file.

## Keeping the suite small

When you touch a test file, merge its copies into tables and delete the tests that check nothing another test does not.

Deleting a test is allowed when it repeats another test or checks a removed feature. Do it in a commit of its own that says which test covered it.

Never delete, skip or loosen a test to make the checks pass, and never commit a focused `.only` test. Only a changed requirement changes a test, and the commit says which requirement.
