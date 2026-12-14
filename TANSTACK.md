# TanStack equivalents in SleekStack

Keep the five existing wrappers. Evaluate TanStack DB only for **My articles**, as proposed in [roadmap item 10.5](ROADMAP.md). The main risk is giving two stores authority over the same article.

## Priority 1: maintain the five wrappers

Versions are from the [workspace lockfile](pnpm-lock.yaml). TanStack supplies the framework-independent API. SleekStack connects it to Effect and the Component lifecycle.

| Local package | TanStack API | Wrapper boundary |
| --- | --- | --- |
| [query](packages/query/src/client.ts) | [query-core 5.104.1](https://github.com/TanStack/query/blob/main/packages/query-core/src/index.ts) | `QueryClientLive` scopes the client. `effectFn` runs Effects and handles cancellation. [UI bindings](packages/query/src/ui.ts) share a `QueryObserver` per AtomStore and query hash. Server renders read without subscribing and [transfer](packages/query/src/transfer.ts) cache changes. |
| [table](packages/table/src/table.ts) | [table-core 9.3.1](https://github.com/TanStack/table/blob/main/packages/table-core/src/index.ts) | `useTable` calls `constructTable` once with Store reactivity. Features stay fixed. Table manages sorting and selection. [My articles](apps/realworld/app/(guarded)/settings/_my-articles.tsx) renders cells and handles deletes. |
| [virtual](packages/virtual/src/virtual.ts) | [virtual-core 3.20.0](https://github.com/TanStack/virtual/blob/main/packages/virtual-core/src/index.ts) | `useWindowVirtualizer` measures rows and sets the scroll margin. `initialRect` aligns the first server and browser renders. The [Infinite feed](apps/realworld/app/_feed.tsx) fetches pages. |
| [pacer](packages/pacer/src/pacer.ts) | [pacer 0.23.1](https://github.com/TanStack/pacer/blob/main/packages/pacer/src/index.ts) | `useDebouncer` and `useThrottler` retain the latest callback and flush pending calls on removal. The [editor](apps/realworld/app/(guarded)/editor/_editor.tsx) controls when to save or publish. |
| [ranger](packages/ranger/src/ranger.ts) | [ranger 0.0.4](https://github.com/TanStack/ranger/blob/main/packages/ranger/src/index.ts) | `useRanger` connects handle movement to Component updates. [Published range](apps/realworld/app/_published.tsx) supplies slider markup and date semantics. |

On upgrades, check Virtual and Ranger first. Both wrappers call `_willUpdate` directly. Virtual also calls `_didMount`.

## Phase 10.5: client collections

[TanStack DB](https://github.com/TanStack/db/blob/main/README.md) supports live queries and optimistic writes. Its [Query collection](https://github.com/TanStack/db/blob/main/packages/query-db-collection/src/query.ts) can use a Query client. Today, [article lists](apps/realworld/modules/articles/application/lists.ts) cache pages by path, page and viewer. [model](packages/model/src/record.ts) keeps one record per type and id. A [Record Adapter](packages/model/src/adapter.ts) reads by id. Writes go through services.

Test a collection backed by the existing Query client. Accept it only if it simplifies My articles, an edit reaches every view, a rejected delete restores the article, and the app still has one Identity Map. Keep [db](packages/db/src/index.ts) for SQLite, Postgres and Migrations.

## Could a smaller wrapper work?

- **Browser history:** [TanStack History](https://github.com/TanStack/router/blob/main/packages/history/src/index.ts) could handle push, replace and traversal events. [SleekStack navigation](packages/router/src/history.ts) still has to wait for Loaders, interrupt superseded navigations, preserve rewrites and restore scroll. TanStack queues history writes. Keep the current implementation unless a prototype removes code and preserves the URL when `navigate()` resolves, including rapid Back navigation.
- **Drafts:** The [settings Page](apps/realworld/app/(guarded)/settings/page.tsx) seeds a Draft from an Account Record Type atom. [Drafts](packages/model/src/draft.ts) use Schema equivalence for `dirty`, including when the user edits a field and then restores its original value. A Form wrapper would still need these rules and writable field atoms. Do not mirror field values in a second store just to run validation.
- **Atoms:** [Core](packages/core/src/index.ts) supports Effect and Stream atoms, idle expiry and `Result`. Replacing only synchronous state with Store would leave those responsibilities in SleekStack. Keep Store inside Table rather than synchronizing two state systems across Pages.

## Keep local APIs where responsibilities differ

| Packages | Closest TanStack comparison and limit |
| --- | --- |
| [core](packages/core/src/index.ts), [model](packages/model/src/draft.ts) | [Store](https://github.com/TanStack/store/blob/main/README.md) overlaps reactive state. [Form](https://github.com/TanStack/form/blob/main/README.md) overlaps field validation. Keep AtomStore, Effect Results and the Draft’s Schema decode and `toDto()` conversion. Table’s internal Store does not replace the app’s AtomStore. |
| [router](packages/router/src/index.ts), [start](packages/start/src/index.ts), [ui-vite](packages/ui-vite/src/index.ts) | [Router and Start](https://github.com/TanStack/router/blob/main/README.md) cover routing, Loaders and streaming. Their [server functions](https://github.com/TanStack/router/blob/main/docs/start/framework/react/guide/server-functions.md) and [Vite setup](https://github.com/TanStack/router/blob/main/docs/start/framework/react/build-from-scratch.md) use different conventions. A switch would require changes to App Directory discovery, RPC Files and Layer composition. |
| [cache](packages/cache/src/index.ts), [jobs](packages/jobs/src/index.ts) | [Query](https://github.com/TanStack/query/blob/main/README.md) caches async results. [Pacer](https://github.com/TanStack/pacer/blob/main/README.md) limits and queues calls. Keep server Cache tags, keyed HTTP Rate limits and database-backed Jobs with Workers and Schedules. |
| [cli](packages/cli/src/commands.ts), [analyze](packages/analyze/src/index.ts), [observability](packages/observability/src/index.ts) | [CLI](https://github.com/TanStack/cli/blob/main/README.md) targets Router and Start projects. [Devtools](https://github.com/TanStack/devtools/blob/main/README.md) supports runtime inspection. Neither replaces Make commands, Analyzer diagnostics, tracing or Health checks. |

No direct equivalent found in the [TanStack projects reviewed](https://github.com/TanStack/router/blob/main/README.md) for these [local contracts](CONTEXT.md):

- [runtime](packages/runtime/src/index.ts), [ui](packages/ui/src/index.ts), [testing](packages/testing/src/index.ts), [i18n](packages/i18n/src/index.ts): Effect execution, JSX rendering and hydration, test execution and Catalogs.
- [auth](packages/auth/src/index.ts), [storage](packages/storage/src/index.ts), [mail](packages/mail/src/index.ts), [notifications](packages/notifications/src/index.ts): Sessions and Policies, file access, mail delivery and inbox records.
- [events](packages/events/src/index.ts), [realtime](packages/realtime/src/index.ts): typed Events and Listeners, Channels and server-sent events. A live collection still needs a source of updates.

Scope: static comparison of all 26 packages. Upstream links follow `main`, not release tags. No compatibility tests or DB prototype were run.
