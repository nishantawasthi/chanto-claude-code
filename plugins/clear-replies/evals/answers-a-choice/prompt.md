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

Should the amounts stay in cents, or move to a decimal type?
