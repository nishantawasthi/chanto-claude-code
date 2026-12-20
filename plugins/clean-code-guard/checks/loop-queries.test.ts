import test from 'node:test';
import assert from 'node:assert';
import { checksQueries, findQueryMisuse } from './loop-queries.ts';
import { denialFor } from '../hooks/guard-denial.ts';

const hitLinesOf = (content: string) => findQueryMisuse(content).map(hit => hit.line);

const DJANGO_IMPORT = 'from django.db import models\n';

const queryMisuse = [
  ['save in a loop', `${DJANGO_IMPORT}for order in orders:\n    order.save()`, [3]],
  ['save with update_fields in a loop', `${DJANGO_IMPORT}for order in orders:\n    order.save(update_fields=['total'])`, [3]],
  ['save in a loop of a file with a model query', 'for order in orders:\n    order.save()\nlatest = Order.objects.first()', [2]],
  ['save in a loop of a rest framework file', 'from rest_framework import serializers\nfor order in orders:\n    order.save()', [3]],
  ['query in a loop', 'for order in orders:\n    customer = Customer.objects.get(pk=order.customer_id)', [2]],
  ['delete in an inline loop body', `${DJANGO_IMPORT}for row in rows: row.delete()`, [2]],
  ['save in a nested block', `${DJANGO_IMPORT}for order in orders:\n    if order.is_paid:\n        order.save()`, [4]],
  ['query in a list comprehension', 'names = [Customer.objects.get(pk=pk).name for pk in ids]', [1]],
  ['query in a generator', 'total = sum(Order.objects.filter(customer=c).count() for c in customers)', [1]],
  ['len of a queryset', 'count = len(Order.objects.filter(is_paid=True))', [1]],
  ['len of a queryset variable', 'count = len(open_queryset)', [1]],
  ['queryset as a truth test', 'if Order.objects.filter(customer=customer):\n    notify()', [1]],
  ['negated queryset in elif', 'if is_new:\n    pass\nelif not Invoice.objects.all():\n    notify()', [3]],
] as const;

for (const [shape, content, lines] of queryMisuse) {
  test(`flags ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(content), lines);
  });
}

const allowedQueries = [
  ['a queryset as the loop iterable', 'for order in Order.objects.filter(is_paid=True):\n    total += order.amount'],
  ['a queryset on a header continuation line', 'for order in (\n    Order.objects.filter(is_paid=True)\n):\n    total += order.amount'],
  ['a comprehension over a queryset', 'ids = [order.id for order in Order.objects.filter(is_paid=True)]'],
  ['a comprehension inside a filter', 'orders = Order.objects.filter(pk__in=[row.order_id for row in rows])'],
  ['one bulk write after the loop', "for order in orders:\n    order.total = 0\nOrder.objects.bulk_update(orders, ['total'])"],
  ['a cache delete in a loop', 'for key in keys:\n    cache.delete(key)'],
  ['count and exists', 'count = Order.objects.filter(is_paid=True).count()\nif Order.objects.filter(customer=customer).exists():\n    notify()'],
  ['len of a list', 'count = len(order_ids)'],
  ['an image save in a loop', 'for image in images:\n    image.save(folder / image.name)'],
  ['a torch save in a loop', 'for epoch in epochs:\n    torch.save(model.state_dict(), path)'],
  ['an http client delete in a loop', 'for url in urls:\n    client.delete(url)'],
  ['a save named in a string', 'for order in orders:\n    log.info("call order.save() once")'],
];

for (const [shape, content] of allowedQueries) {
  test(`allows ${shape}`, () => {
    assert.deepStrictEqual(hitLinesOf(content), []);
  });
}

test('skips a hit line that was already in the file', () => {
  const content = `${DJANGO_IMPORT}for order in orders:\n    order.save()`;
  assert.deepStrictEqual(findQueryMisuse(content, { existingLines: new Set(['order.save()']) }), []);
});

test('reads Django from the file already on disk when the write shows none', () => {
  const content = 'for order in orders:\n    order.save()';
  assert.deepStrictEqual(findQueryMisuse(content, { existingContent: DJANGO_IMPORT }).map(hit => hit.line), [2]);
});

test('checks python files outside tests only', () => {
  assert.ok(checksQueries('app/orders.py'));
  assert.ok(!checksQueries('app/tests/test_orders.py'));
  assert.ok(!checksQueries('app/orders.ts'));
});

test('the guard denies a save in a loop under [queries]', () => {
  const reason = denialFor('app/orders.py', `${DJANGO_IMPORT}for order in orders:\n    order.save()`);
  assert.match(reason ?? '', /\[queries\][\s\S]*bulk_update/);
});
