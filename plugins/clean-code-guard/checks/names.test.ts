import test from 'node:test';
import assert from 'node:assert';
import { findBadNames } from './names.ts';

const longReturnType = `Promise<${Array.from({ length: 12 }, (_, index) => `Map<InvoiceNumber, OpenInvoice${index}>`).join(' | ')}>`;

const functionsWithALongReturnType = [
  ['an arrow function', `const loadOpenInvoices = (info: Filter): ${longReturnType} => fetchInvoices(info);`],
  ['a method', `class Ledger {\n  loadOpenInvoices(info: Filter): ${longReturnType} {\n  }\n}`],
];

for (const [shape, content] of functionsWithALongReturnType) {
  test(`a parameter of ${shape} is checked however long its return type is`, () => {
    assert.deepStrictEqual(findBadNames(content, '//').map(hit => hit.name), ['info']);
  });
}
