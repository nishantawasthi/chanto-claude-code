# Data and speed

## Types

One kind of value has one type and one format everywhere: in the database, the API and the UI.

- A yes or no fact is a boolean, or a nullable boolean when "not asked yet" is a real answer. Never the text yes and no, `y` and `n`, or `on` and `off`. The hook denies a choice list whose only choices are such a pair.
- Dates, money, codes and statuses each have one form across the app: a date is a date type until the screen formats it, money is an integer of the smallest unit or a decimal, never a float, and a status is one code list.
- The screen turns a value into words when it shows it, in the repo's one formatter. The database and the API keep the type.

## Queries

No query inside a loop. Load related rows in one go: a join, or in Django `select_related` for a foreign key and `prefetch_related` for a reverse or many to many relation.

Each list endpoint has a test that counts its queries, so an N+1 problem fails that test when it comes back. In pytest-django the fixture is `django_assert_num_queries`. The hook denies a Django `save()`, `delete()` or `.objects` query inside a loop or comprehension.

Count and check in the database with `count()` and `exists()`, never by loading the rows. The hook denies `len()` of a queryset and `if X.objects.filter(...):` without `.exists()`.

## Lists

A list that can grow past about 100 rows is paginated, searched and filtered in the API, never only on the screen.

## Indexes

An index is added for a query the code really runs, in the same change as that query, once `EXPLAIN (ANALYZE, BUFFERS)` on realistic volume shows that it helps. Every index slows each write to its table. Primary keys, unique constraints and a Django `ForeignKey` already have one, so never add a second that repeats them. Add other indexes with `Meta.indexes`, each with a comment naming the query it serves.

## Writes

Many rows are written in bulk, with `bulk_create`, `bulk_update` or one `update()`, never with `save()` in a loop. Bulk writes send no signals, so check that no listener depends on them.

Writes that belong together go in one transaction.

## Speed

Measure before you make anything faster. No cache, stored copy or background job without a measured need.

A screen fetches what it needs in parallel, never one request waiting on another that it does not depend on.
