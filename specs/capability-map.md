# Capability map: data, API and admin completeness

**Created**: 2026-12-17
**Status**: Approved 2026-12-17 with the decisions below. Module specs are written and reviewed one at a time: [038](038-model-fields/spec.md), [039](039-model-constraints/spec.md) and [041](041-query-operators/spec.md) are done.

## Objective

An app builder declares a Model once and gets correct storage, validation, queries, a bounded and filterable API, and an admin from it, without writing SQL or request parsing for the common cases. At the start of this work, a Model had five field kinds, a Collection Controller's default `list` returned every row, and Conduit wrote paging, filters and joins by hand.

Success for the whole map: each module's Conduit result below passes on SQLite and Postgres, and Conduit's public REST answers stay the same unless a module spec says otherwise.

## Modules

Each module becomes one Spec Kit feature, `specs/<number>-<module id>/`. Existing specs keep their IDs and paths.

| Number | Module id           | Responsibility                                                                                                                          | Package                     | Depends on                                                       |
| ------ | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| 038    | `model-fields`      | More field types, starting with datetime, boolean and JSON. Limits and checks on a field, read by Serializers, Repositories and Drafts  | `model`, `record`           | none                                                             |
| 039    | `model-constraints` | Indexes, unique sets of fields, database checks, and an index on each foreign key                                                       | `model`                     | `model-fields`                                                   |
| 040    | `migration-changes` | Generated column changes and renames, reversible Migrations, a status command, and a check that fails when Models and Migrations differ | `model`, `db`, `cli`        | `model-constraints`                                              |
| 041    | `query-operators`   | Comparison filters, ordering, limit and count on a Repository. Bulk writes, increments, insert-or-ignore and upsert                     | `model`                     | `model-fields`                                                   |
| 042    | `model-relations`   | Declared relations in both directions and through a join table, loaded in a fixed number of queries                                     | `model`                     | `query-operators`                                                |
| 043    | `api-pagination`    | Offset, page and cursor pages for Collection Controllers. A default `list` is always bounded                                            | `start`                     | `query-operators`                                                |
| 044    | `api-filters`       | Declared filter, search and ordering fields on a Collection Controller, decoded from the query and listed in the OpenAPI document       | `start`, `analyze`          | `api-pagination`                                                 |
| 045    | `api-actions`       | `PATCH`, extra actions on an Action Set, one declaration for its routes, and Rate limits declared per action                            | `start`, `analyze`, `cache` | none                                                             |
| 046    | `nested-writes`     | A Serializer that validates and saves related rows with their parent in one transaction                                                 | `record`, `model`, `start`  | `model-relations`, `api-actions`                                 |
| 047    | `api-docs`          | Authentication schemes in the OpenAPI document, and a way to send a request from the reference                                          | `start`                     | none                                                             |
| 048    | `auth-accounts`     | Reusable account fields, roles with stored grants, password rules, and rehashing when the hash settings change                          | `auth`, `model`             | `migration-changes`                                              |
| 049    | `cli-tools`         | Commands an app defines, an interactive shell with the app's services, and export and load of rows                                      | `cli`                       | `auth-accounts`, for its Conduit use                             |
| 050    | `admin`             | Generated lists, search, forms and bulk actions over chosen Models, for permitted accounts only                                         | new: `admin`                | `model-relations`, `api-filters`, `api-actions`, `auth-accounts` |
| 051    | `http-delivery`     | Response compression and conditional requests (`ETag`, 304)                                                                             | `start`                     | none                                                             |
| 052    | `site-feed`         | An RSS or Atom Site file                                                                                                                | `start`                     | none                                                             |

## Build order

1. `model-fields` → `model-constraints` → `migration-changes`.
2. `query-operators` → `api-pagination` → `api-filters`. `model-relations` can start after `query-operators`.
3. `api-actions` → `nested-writes` (also needs `model-relations`). `api-docs` is independent.
4. `auth-accounts` → `cli-tools` and `admin` (also see the dependencies for `admin` above).

Any time: `http-delivery`, `site-feed`.

Wave 1 goes first because later modules store and query what it defines. `api-pagination` fixes the unbounded default `list`, so it is the first module of the API work.

## Conduit result per module

The constitution requires an observable use in `apps/realworld`. These are the results each module spec expands into acceptance scenarios.

| Module              | Result in Conduit                                                                                                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `model-fields`      | An empty or overlong article title is refused beside its field in the editor and with 422 over REST. Comment dates are datetimes. A Saved draft's tags are a JSON field, so `drafts.ts` no longer parses them. A reader can turn the weekly digest off |
| `model-constraints` | `articles_feed` and `articles_author` are declared on `ArticleModel`, and a test finds both in the migrated database                                                                                                                                   |
| `migration-changes` | A generated Migration turns the article dates from text into datetimes on a populated database, and reversing it restores them. CI fails if a Model changes without a Migration                                                                        |
| `query-operators`   | Favoriting, following, saving new tag names in bulk and the view count use Repository operations instead of their own queries                                                                                                                          |
| `model-relations`   | A page of 1, 10 or 50 articles with authors and tags takes the same number of queries                                                                                                                                                                  |
| `api-pagination`    | `/api/articles` and the feed keep their answers with no `limit` or `offset` parsing of their own. The Infinite feed shows no article twice when one is published while it scrolls                                                                      |
| `api-filters`       | Tag, author, favorited and Published range filters are declared and appear as parameters in `/api/docs`. An undeclared ordering field is refused                                                                                                       |
| `api-actions`       | Favoriting an article is an action of its Action Set at the same address. Posting comments has a declared Rate limit                                                                                                                                   |
| `nested-writes`     | Publishing an article saves its tags with it, and a refused tag leaves neither                                                                                                                                                                         |
| `api-docs`          | `/api/docs` shows which operations need a token and can send one                                                                                                                                                                                       |
| `auth-accounts`     | A moderator can delete any comment and another reader cannot. An old password hash is replaced at the next login                                                                                                                                       |
| `cli-tools`         | A Conduit command makes an account a moderator. The shell can read an article through its Repository                                                                                                                                                   |
| `admin`             | A moderator finds, edits and removes articles and comments. Anyone else gets the same answer as for a missing page                                                                                                                                     |
| `http-delivery`     | A repeated request for an unchanged article list answers 304, and a large page is sent compressed. Private pages stay `private, no-store`                                                                                                              |
| `site-feed`         | A feed reader can follow all articles or one author                                                                                                                                                                                                    |

## Conditional modules

No current Conduit feature needs these. Each keeps an id and a start condition, as in roadmap phase 9.

| Module id            | Responsibility                                                                                         | Start when                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `more-field-types`   | Decimal, UUID, date only, time, duration and binary fields                                             | A Conduit table needs one                          |
| `more-aggregates`    | Sum, min, max and average on a Repository, and get-or-create                                           | A Conduit query needs one                          |
| `mail-options`       | Attachments, cc, bcc and reply-to                                                                      | A Conduit mail needs one                           |
| `api-versioning`     | Several versions of one Controller                                                                     | A second API version is planned                    |
| `response-formats`   | Negotiated formats besides JSON                                                                        | A client needs one                                 |
| `multiple-databases` | More than one `Db`, with read replicas                                                                 | A deployment needs one                             |
| `model-inheritance`  | One Model's table extending another's. Sharing field declarations already works by spreading an object | Two Conduit Models need a shared parent row        |
| `project-starter`    | A command that creates a new app                                                                       | The packages are published. They are private today |

Social login and object storage already have specs: [025](025-social-login/) and [026](026-object-storage/). This map does not repeat them.

## Shared by every module spec

- **Tests**: Vitest, in the package's `src/__tests__` and in `apps/realworld/test`. Database behavior runs on SQLite and Postgres. Use the commands in [AGENTS.md](../AGENTS.md#verify-this-change).
- **Always**: use the terms in [CONTEXT.md](../CONTEXT.md) and add new ones there. Update the guide, README tables and API reference. Give each breaking change a section in `upgrading.mdx`. Keep types inferred from the Model through to the browser.
- **Ask first**: a new dependency, a change to Conduit's public REST answers, a change to an existing Migration.
- **Never**: hand-edit generated files, open a second connection beside `Db`, or let a request filter, order by or write a field the app did not declare.

## Decisions

Approved by the maintainer on 2026-12-17.

1. **Capabilities Conduit does not use** stay in the conditional table. Constitution principle I is unchanged.
2. **The admin** is included, last, as its own package. The roadmap no longer lists it as out of scope.
3. **Repositories** cover one table and its declared relations. Every other query stays in Kysely.
4. **Password rules** are opt-in. Conduit uses rehashing and keeps no minimum length, as decided in roadmap item 4.2.

Choices inside one module, such as how each Dialect stores a datetime or the default page size, belong in that module's spec.
