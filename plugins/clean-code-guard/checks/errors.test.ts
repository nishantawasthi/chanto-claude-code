import test from 'node:test';
import assert from 'node:assert';
import path from 'path';
import { spawnSync } from 'child_process';
import { findSwallowedErrors } from './errors.ts';
import type { CommentMarker } from './source-text.ts';

const guard = path.join(import.meta.dirname, '..', 'hooks', 'guard.ts');

function denialFor(filePath: string, content: string, env: Record<string, string> = {}) {
  const guardRun = spawnSync('node', [guard], {
    input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: filePath, content } }),
    encoding: 'utf8',
    env: { ...process.env, CLEAN_CODE_GUARD: '', ...env },
  });
  return guardRun.stdout ? JSON.parse(guardRun.stdout).hookSpecificOutput.permissionDecisionReason : null;
}

const hitLinesOf = (content: string, marker: CommentMarker) => findSwallowedErrors(content, marker).map(hit => hit.line);

const swallowingScripts = [
  ['bare catch', 'try { run(); } catch {}'],
  ['catch with binding', 'try { run(); } catch (error) {}'],
  ['typed binding', 'try { run(); } catch (error: unknown) { }'],
  ['braces across lines', 'try {\n  run();\n} catch (error) {\n\n}'],
  ['promise catch with empty block', 'load().catch(() => {});'],
  ['promise catch returning undefined', 'load().catch(() => undefined);'],
  ['promise catch returning null', 'load().catch((error) => null);'],
  ['between jsx texts holding apostrophes', "const actions = <div><p>Don't</p><button onClick={() => { try { run(); } catch {} }}>it's</button></div>;"],
  ['after jsx on the same line', 'const notice = <p>{name} ok</p>; try { run(); } catch {}'],
];

for (const [shape, content] of swallowingScripts) {
  test(`flags a swallowing script handler: ${shape}`, () => {
    assert.strictEqual(findSwallowedErrors(content, '//').length, 1);
  });
}

const swallowingPython = [
  ['except pass', 'try:\n    run()\nexcept ValueError:\n    pass'],
  ['bare except ellipsis', 'try:\n    run()\nexcept:\n    ...'],
  ['inline except pass', 'try:\n    run()\nexcept (KeyError, ValueError) as error: pass'],
];

for (const [shape, content] of swallowingPython) {
  test(`flags a swallowing Python handler: ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(content, '#'), [3]);
  });
}

const handledScripts = [
  ['why comment in block', 'try { run(); } catch (error) { /* the cache is optional */ }'],
  ['why comment on its own line', 'try {\n  run();\n} catch {\n  // a missing file means no saved state yet\n}'],
  ['logs the cause', 'try { run(); } catch (error) { logger.error("sync failed", { orderId, error }); }'],
  ['rethrows', 'try { run(); } catch (error) { throw new SyncError(orderId, { cause: error }); }'],
  ['promise catch with comment', 'load().catch(() => { /* prefetch only */ });'],
  ['promise catch that logs', 'load().catch(error => logger.warn(error));'],
  ['catch inside a string', 'const sample = "try { run(); } catch {}";'],
  ['trailing comment on a promise catch line', 'load().catch(() => null); // missing user is fine'],
  ['trailing comment on a try catch line', 'try { run(); } catch {} // cache is optional'],
  ['comment on the line above a promise catch', '// prefetch only\nload().catch(() => {});'],
  ['reason in Japanese', 'try { run(); } catch { /* プリフェッチのみなので失敗しても問題ない */ }'],
  ['ticket reference only', 'try { run(); } catch { /* #123 */ }'],
  ['class method named catch', 'class Pending {\n  catch(onRejected) {}\n}'],
  ['method named catch after another method', 'class Pending {\n  then(onResolved) { return onResolved; }\n  catch(onRejected) {}\n}'],
  ['catch called on an object', 'promise.catch(function () {});'],
];

for (const [shape, content] of handledScripts) {
  test(`allows a script handler: ${shape}`, () => {
    assert.deepStrictEqual(findSwallowedErrors(content, '//'), []);
  });
}

const handledPython = [
  ['why comment in block', 'try:\n    run()\nexcept KeyError:\n    # an unknown key means the default applies\n    pass'],
  ['trailing why comment', 'try:\n    run()\nexcept KeyError:\n    pass  # an unknown key means the default applies'],
  ['logs the cause', 'try:\n    run()\nexcept KeyError as error:\n    logger.warning("lookup failed", extra={"order_id": order_id})\n    pass'],
  ['rethrows', 'try:\n    run()\nexcept KeyError as error:\n    raise LookupFailed(order_id) from error'],
  ['why comment on the line above', 'try:\n    import yaml\n# optional dep\nexcept ImportError:\n    pass'],
];

for (const [shape, content] of handledPython) {
  test(`allows a Python handler: ${shape}`, () => {
    assert.deepStrictEqual(findSwallowedErrors(content, '#'), []);
  });
}

const ignoringOnlyComments = [
  ['in a catch block', 'try { run(); } catch (error) { /* ignore */ }', '//'],
  ['above a promise catch', '// intentionally ignored\nload().catch(() => {});', '//'],
  ['trailing a try catch line', 'try { run(); } catch {} // swallow the error', '//'],
  ['in a Python handler', 'try:\n    run()\nexcept KeyError:\n    # ignore errors\n    pass', '#'],
  ['trailing a Python pass', 'try:\n    run()\nexcept KeyError:\n    pass  # safe to ignore', '#'],
] as const;

for (const [place, content, marker] of ignoringOnlyComments) {
  test(`a comment that only says the error is ignored is no reason: ${place}`, () => {
    assert.strictEqual(findSwallowedErrors(content, marker).length, 1);
  });
}

test('a comment on the line above a handler does not cover a handler two lines below', () => {
  assert.strictEqual(findSwallowedErrors('// prefetch only\n\nload().catch(() => {});', '//').length, 1);
});

test('a trailing comment on the line above belongs to that line, not the handler', () => {
  assert.strictEqual(findSwallowedErrors('run(); // first\nload().catch(() => {});', '//').length, 1);
});

test('an empty catch that predates the write is not flagged', () => {
  const content = 'try {\n  run();\n} catch (error) {}';
  const existingLines = new Set(content.split('\n').map(line => line.trim()));
  assert.deepStrictEqual(findSwallowedErrors(content, '//', { existingLines }), []);
});

test('an empty except that predates the write is not flagged', () => {
  const content = 'try:\n    run()\nexcept ValueError:\n    pass';
  const existingLines = new Set(content.split('\n').map(line => line.trim()));
  assert.deepStrictEqual(findSwallowedErrors(content, '#', { existingLines }), []);
});

test('the hit names the line the handler starts on', () => {
  assert.deepStrictEqual(hitLinesOf('const first = 1;\n\ntry {\n  run();\n} catch (error) {\n}', '//'), [5]);
});

test('the guard denies a swallowed error with the errors category', () => {
  const reason = denialFor('a.ts', 'try {\n  run();\n} catch (error) {}');
  assert.ok(reason && reason.includes('[errors]'), reason);
  assert.ok(reason.includes('L3: } catch (error) {}'), reason);
  assert.ok(reason.includes('never personal data or secrets'), reason);
  assert.ok(reason.includes('a comment on or above the handler'), reason);
});

test('the guard checks test files for swallowed errors too', () => {
  const reason = denialFor('a.test.ts', 'try {\n  run();\n} catch {}');
  assert.ok(reason && reason.includes('[errors]'), reason);
});

test('comments-only mode skips the swallowed error check', () => {
  assert.strictEqual(denialFor('a.ts', 'try {\n  run();\n} catch {}', { CLEAN_CODE_GUARD: 'comments' }), null);
});
