---
max_turns: 5
allowed_tools: []
tags: [from-real-sessions]
---

Facts from our bookshop project: on 3 March we agreed to change the nightly job that marks orders as shipped (BK-310). Today the job uses a guessed shipping date when the real one is missing, and accounting books the sale on that date. In February that put 12 sales in the wrong month. The change makes the job wait for the real date. It is half built, and nothing is released.

I'm a bit confused. Why do we need to make this change, and when did we decide it?
