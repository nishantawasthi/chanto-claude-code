---
max_turns: 5
allowed_tools: []
---

Simpler: say this reply of yours again in easier words.

> The deploy failed because the migration takes an exclusive lock on the orders table while the old workers still hold open transactions, so it hits the lock timeout and rolls back. Draining the workers before the migration releases those transactions, and the lock is then granted at once. No data changed, since the rollback restored the previous schema.
