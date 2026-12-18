import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allocateBudgets } from './budget.ts';

const sumOf = (counts: number[]) => counts.reduce((total, count) => total + count, 0);

test('a field just over the floor stays whole beside a large one, which pays the difference', () => {
  const [resultBudget, errorBudget] = allocateBudgets([200_000, 1_200], 8000);

  assert.equal(errorBudget, 1_200);
  assert.ok(resultBudget >= 6_799 && resultBudget + errorBudget <= 8000, `result ${resultBudget}, error ${errorBudget}`);
});

test('a field far over the floor is still cut in proportion', () => {
  const [resultBudget, stderrBudget] = allocateBudgets([200_000, 50_000], 8000);

  assert.ok(stderrBudget < 50_000 && stderrBudget > 1000);
  assert.ok(sumOf([resultBudget, stderrBudget]) <= 8000);
});

test('near floor fields never push the total past the cap', () => {
  const budgets = allocateBudgets([900, 900, 900, 900], 2000);

  assert.ok(sumOf(budgets) <= 2000, `${sumOf(budgets)} characters in ${budgets}`);
});
