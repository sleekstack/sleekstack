# Data model: Query operators on a Repository

No table, column or Migration changes. This module changes how Repositories reach existing tables.

## Conduit tables and their Repositories

| Table            | Model                                         | Repository before                                    | Repository after             | Operations Conduit uses                                                            |
| ---------------- | --------------------------------------------- | ---------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------- |
| `articles`       | `ArticleModel`                                | `ArticleRepository`                                  | same                         | `increment({ id }, { views: 1 })`; own queries for lists, tags, digest, lock       |
| `favorites`      | `FavoriteModel`, key `(userId, articleId)`    | written by `ArticleRepository.favorite`/`unfavorite` | `FavoriteRepository` (new)   | `create(…, { onConflict: 'ignore' })`, `delete`                                    |
| `follows`        | `FollowModel`, key `(followerId, followedId)` | `FollowRepository.follow`                            | `FollowRepository`           | `create(…, { onConflict: 'ignore' })` replaces `follow`; `get`, `delete` unchanged |
| `tags`           | `TagModel`, `name` unique                     | written by `ArticleRepository.replaceTags`           | `TagRepository` (new)        | `createMany(…, { onConflict: 'ignore' })`, `filter({ name: { in } })`              |
| `article_tags`   | `ArticleTagModel`, key `(articleId, tagId)`   | written by `ArticleRepository.replaceTags`           | `ArticleTagRepository` (new) | `delete({ articleId })`, `createMany`                                              |
| `drafts`         | `DraftModel`, key `(authorId, target)`        | `DraftRepository.upsert`                             | `DraftRepository`            | `upsert(…, { conflict: ['authorId', 'target'] })`                                  |
| `retired_covers` | `RetiredCoverModel`, key `(coverKey)`         | `CoverRepository.retire` own insert                  | `CoverRepository`            | `create({ coverKey }, { onConflict: 'ignore' })` inside `retire`                   |

## Operation states

| Operation                    | Conflict or empty input                                                                                   | Inside a transaction      | Outside one                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------- | ----------------------------------- |
| `create` with ignore         | Conflict: answers `undefined`, no row changes                                                             | Uses it                   | One statement                       |
| `createMany`                 | `[]`: no query, answers `[]`                                                                              | Chunks run in a savepoint | Chunks run in their own transaction |
| `upsert`                     | Conflict: updates the listed fields, answers the stored row                                               | Uses it                   | One statement                       |
| `increment`                  | No matching row: no change, no failure                                                                    | Uses it                   | One statement                       |
| `filter` / `count` with `in` | `[]`: matches nothing; over the limit: split ([R3](research.md#r3-lists-longer-than-the-parameter-limit)) | Uses it                   | One query per slice                 |
