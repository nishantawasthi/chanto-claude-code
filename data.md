# Data and speed

## Queries

No query inside a loop. Load related rows in one go: a join, or in Django `select_related` for a foreign key and `prefetch_related` for a reverse or many to many relation.

Each list endpoint has a test that counts its queries, so an N+1 problem fails that test when it comes back. In pytest-django the fixture is `django_assert_num_queries`.

Count and check in the database with `count()` and `exists()`, never by loading the rows.

## Lists

A list that can grow past about 100 rows is paginated, searched and filtered in the API, never only on the screen.

## Indexes

A column that a query filters, sorts or joins on gets an index, in the same change as the query. Django indexes a `ForeignKey` by itself. Add other indexes with `Meta.indexes`.

## Writes

Many rows are written in bulk, with `bulk_create`, `bulk_update` or one `update()`, never with `save()` in a loop. Bulk writes send no signals, so check that no listener depends on them.

Writes that belong together go in one transaction.

## Speed

Measure before you make anything faster. No cache, stored copy or background job without a measured need.

A screen fetches what it needs in parallel, never one request waiting on another that it does not depend on.
