# 029 decisions

- Read `savedDraft` from `modules/shared/loaders.ts`. `DraftsApi.get` requires a viewer, checks ownership for a slug and reads by author and target in `modules/articles/services/drafts.ts`. A client snapshot could show unsaved edits. A token link would confer access.
- Use `/preview` and `/preview/[slug]` under `(guarded)`. A separate path avoids reserving an article slug or varying public pages by a query parameter. Use a native new-tab link to retain unsaved form values and request fresh server data instead of prefetching.
- Use the article Markdown renderer, not raw HTML or the public article component with its view counter and social actions. Preview covers saved text only.
- Use 022's snapshot writer through `test/cover-export.ts` with SQLite and source assets. This checks real files without a production build. Require explicit guarded refusals as well. Use `prerenderReport` to store fresh anonymous copies before repeating the comparison.
