---
max_turns: 5
allowed_tools: []
---

This is src/invoices.ts in our app:

```ts
export type Invoice = { id: string; customer: string; amountCents: number; isPaid: boolean }

export function unpaidInvoices(invoices: Invoice[]): Invoice[] {
  return invoices.filter(invoice => !invoice.isPaid)
}
```

What does it do, and is anything wrong with it?
