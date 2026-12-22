# Feature Specification: Query operators on a Repository

**Feature Branch**: `develop` (existing branch, feature 041)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `query-operators` in the [capability map](../capability-map.md)
**Input**: Give a Repository the operations Conduit now writes as its own Kysely queries: insert-or-ignore, upsert, increments, bulk writes, comparison filters, ordering, limits and a count.

## Objective

An app builder reaches for a Repository's operations for the common writes and reads of one table, and writes Kysely only for joins and SQL the operations cannot express. Today a Repository filters by equal values only, writes one row at a time, and has no order, limit or count. So Conduit writes `onConflict`, `views + 1` and its tag batches by hand in five Repositories, and a Collection Controller's default `list` can only call `all()`. That is why `api-pagination` waits on this module.

## Clarifications

### Session 2026-12-21

- Q: The capability map lists simple aggregates (sum, min, max, average) and get-or-create, which Conduit does not use. Keep them? → A: No. Keep `count` only. The other aggregates and get-or-create move to the conditional table as `more-aggregates`, to start when a Conduit query needs one.
- Q: Ordering, limits and comparisons other than `in` get their Conduit use through `api-pagination` and `api-filters`. Build them here? → A: Yes, with package tests. This module's Conduit result is the write operations the map names plus the tag read by `in`. The plan records why principle I is met one module later.
- Q: Should an ordered read always end with the primary key, so rows with equal values keep one order between pages? → A: Yes, always.

## User Scenarios & Testing

### User Story 1 - Write a row once, whoever gets there first (Priority: P1)

A reader taps the favorite button twice quickly, or follows an author from two tabs. Conduit keeps one favorite and one follow, says whether the follow was new, and shows the same counts as today. The Repositories write it with an insert-or-ignore operation, not their own `onConflict`.

**Why this priority**: Five Conduit queries repeat the same conflict handling. Each is a place where a write can check a field wrongly or skip the Model's insert Schema.

**Independent Test**: Favorite, follow and retire a cover twice, at the same time and one after the other, on SQLite and Postgres.

**Acceptance Scenarios**:

1. **Given** a reader who has not favorited an article, **When** two favorite requests arrive at once, **Then** one favorite row exists, both answers show `favorited: true` and `favoritesCount` 1, and neither fails.
2. **Given** a reader who already follows an author, **When** they follow again, **Then** the operation reports the follow as not new, no notification is sent, and the profile answer is the same as today.
3. **Given** an author editing an article, **When** the editor autosaves the same Saved draft many times, **Then** one draft row holds the latest values. The draft is written by the upsert operation on `(authorId, target)`.
4. **Given** a cover key retired twice, **When** both retirements run, **Then** one retired-cover row exists.
5. **Given** a value the Model's insert Schema refuses, **When** it reaches an insert-or-ignore or an upsert, **Then** it is a defect before any query runs, as with `create` today.

### User Story 2 - Count a view without losing one (Priority: P1)

Many readers open the same article at once. Each open adds exactly one view.

**Why this priority**: A read-then-write increment loses views under load. The increment must be one statement, whoever calls it.

**Independent Test**: Run 100 concurrent increments of one article's views on both Dialects and read the count.

**Acceptance Scenarios**:

1. **Given** an article with 0 views, **When** 100 increments of 1 run concurrently, **Then** it has 100 views on SQLite and on Postgres.
2. **Given** `ArticleRepository`, **When** this module is done, **Then** it has no `incrementViews` method of its own: `Articles` calls the Repository's increment operation.
3. **Given** a field that is not an integer, **When** an app passes it to the increment operation, **Then** it fails the type check.

### User Story 3 - Save any number of tags in one go (Priority: P2)

An author publishes an article with many tags, some new and some already used. Every tag is saved once and linked to the article, as today.

**Why this priority**: `replaceTags` batches by hand to stay under each Dialect's parameter limit. A bulk operation should know that limit.

**Independent Test**: Publish articles with 0, 1 and 1,200 tags, half of them already in use, on both Dialects.

**Acceptance Scenarios**:

1. **Given** 1,200 tag names with 600 already stored, **When** the article is published, **Then** `tags` holds each name once and `article_tags` links all 1,200 to the article. No batch size is written in Conduit.
2. **Given** an empty tag list, **When** the article is published, **Then** no tag query fails and no SQL with an empty `in ()` is sent.
3. **Given** a failure partway through a bulk write, **When** the article's transaction ends, **Then** no tag row from that write remains.
4. **Given** the tag ids are read back by name, **When** that read runs, **Then** it uses the Repository's `in` filter, not an own query.

### Edge Cases

- A filter with `in` and an empty list matches nothing. `notIn` with an empty list matches every row the rest of the filter matches.
- `null` keeps today's meaning in a filter: an equal-to-`null` filter matches a null column. A not-equal-to-`null` filter matches a non-null one. Ordering comparisons (`<`, `>=` and so on) with `null` fail the type check.
- Comparisons on a datetime follow time on both Dialects, as feature 038 requires. A text field declared `nocase` compares and orders without case on both Dialects.
- Comparisons and ordering on a JSON field fail the type check.
- An update or delete with only comparison filters still needs at least one filter, as today.
- An insert-or-ignore that ignores the row reports that, and does not return the stored row.
- An upsert's conflict target must be the primary key or a unique field. A field the Model lacks fails the type check; any other target is a defect before a query runs.
- A bulk write of zero rows sends no query.

## Requirements

### Functional Requirements

- **FR-001**: A Repository's filters MUST accept, per field, equal to, not equal to, less than, at most, greater than, at least, in a list and not in a list, beside the equal values they accept today. Several conditions on one field MUST all apply.
- **FR-002**: `filter` and `all` MUST accept an ordering by one or more fields, each ascending or descending, and a limit and offset. Every ordered read MUST end with the primary key, so rows with equal values keep one order.
- **FR-003**: A Repository MUST count the rows that match a filter, in one query.
- **FR-004**: A Repository MUST insert one row or many rows and ignore those that conflict with the primary key or a unique field, reporting which were inserted.
- **FR-005**: A Repository MUST upsert one row on a named conflict target: insert it, or update the listed fields of the row it conflicts with.
- **FR-006**: A Repository MUST insert many rows in one operation, splitting them below each Dialect's parameter limit. The whole operation MUST succeed or leave no row, inside the caller's transaction or its own.
- **FR-007**: A Repository MUST add an amount to integer fields of the matching rows in one statement, never by reading first.
- **FR-008**: Every write operation MUST check its values with the Model's insert or update Schema before it runs, as `create` and `update` do. A refused value MUST stay a defect. An increment checks only that its amount is an integer: a field's limits need the stored value, which belongs to database checks in `model-constraints`.
- **FR-009**: Field names, comparisons and values MUST be typed from the Model. An unknown field, a comparison the field's type does not support, or a wrong value type MUST fail the type check.
- **FR-010**: Every operation MUST run in the Db's current transaction and give the same result on SQLite and Postgres.
- **FR-011**: Conduit MUST favorite, unfavorite, follow, save a Saved draft, retire a cover, save tags and count views with these operations. Its REST answers MUST NOT change.
- **FR-012**: An existing Repository, its own queries and every current call of `filter`, `get`, `update` and `delete` MUST keep working with no change.

### Key Entities

- **Repository**: gains the operations above. Its `CONTEXT.md` entry lists them.
- **Favorite**, **Tag** and **Article tag**: each gets its own Repository, so writing them stops going through `ArticleRepository`'s Kysely.

## Interface sketch

For review of the direction only. The plan settles names and types.

```ts
function* sketch() {
  const follow = yield* follows.create({ followerId, followedId }, { onConflict: 'ignore' }) // undefined if it existed
  yield* favorites.create({ userId, articleId }, { onConflict: 'ignore' })
  yield* drafts.upsert({ ...values, authorId, target }, { conflict: ['authorId', 'target'] })
  yield* articles.increment({ id }, { views: 1 })

  yield* tags.createMany(
    names.map((name) => ({ name })),
    { onConflict: 'ignore' },
  )
  const stored = yield* tags.filter({ name: { in: names } })
  yield* articleTags.createMany(stored.map((tag) => ({ articleId, tagId: tag.id })))

  const page = yield* comments.filter({ articleId }, { orderBy: [['createdAt', 'desc']], limit: 20, offset: 40 })
  const total = yield* comments.count({ articleId })
}
```

## Success Criteria

### Measurable Outcomes

- **SC-001**: No `onConflict` and no update by an arithmetic expression remain in `apps/realworld/modules`, except in a statement that also sets other fields: `UserRepository.updateSettings` and `resetPassword` bump `sessionEpoch` with the new password in one compare-and-set update (amended during implementation, 2026-12-21). `ArticleRepository` has no `favorite`, `unfavorite` or `incrementViews`, `FollowRepository` no `follow`, and `DraftRepository` no `upsert`.
- **SC-002**: 100 concurrent view increments add exactly 100 on SQLite and Postgres.
- **SC-003**: Publishing with 1,200 tags, half new, stores and links every tag on both Dialects, and no batch size appears in Conduit.
- **SC-004**: Two concurrent favorites, follows or cover retirements leave one row each and fail no request.
- **SC-005**: Each comparison, order, limit, count and write operation has a package test that runs on SQLite and Postgres, including the empty-list and null cases above.
- **SC-006**: Every existing test of `model` and Conduit passes, changed only where this spec moves a query to an operation.

## Testing Strategy

- Package tests in `packages/model/src/__tests__`: each operation and edge case on both Dialects, the parameter limit split, all-or-nothing bulk writes, and type tests for fields, comparisons and conflict targets.
- Conduit tests in `apps/realworld/test`: the scenarios above. The concurrency tests run on Postgres, where two connections race.

```sh
pnpm turbo run test typecheck --filter=@sleekstack/model...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

## Boundaries

These add to the [shared boundaries](../capability-map.md#shared-by-every-module-spec).

- **Always**: compare the SQL an operation sends with the own query it replaces, so no Conduit write takes an extra round trip, except the one the Assumptions allow for tags. Keep `@sleekstack/model` free of a driver in the browser.
- **Ask first**: a write that reads before it writes. An operation that spans two tables.
- **Never**: let an operation build SQL from a field name or value without the Model's types, or run outside the Db's transaction.

## Out of Scope (Deferred)

- Pages for Collection Controllers and their bounded default `list`: `api-pagination`.
- Filters declared on a Controller and decoded from a request: `api-filters`.
- Joins, related rows and counts across tables, such as `favoritesCount` and Conduit's article and comment lists: `model-relations`, or Kysely under decision 3.
- Indexes and unique sets of fields: `model-constraints`. The conflict targets this module needs are already primary keys or unique fields.
- Text search, `like` and comparisons inside JSON.
- Sum, min, max, average and get-or-create: `more-aggregates`.

## Assumptions

- Each Dialect's parameter limit is a fixed number the Repository knows: 65,535 on Postgres and 32,766 on the SQLite that Node 22's `node:sqlite` ships (3.50.4, measured).
- Conduit's `article_tags` insert can take one more round trip per batch than its current insert-from-select, since a batch is at most a few thousand tags.
