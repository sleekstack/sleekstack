---
satisfies: [R4, R5]
---
# fn-72-realworld-on-record-types.5 realworld: writes push and evict; editor and settings Drafts seed from records

Touches: [apps/realworld/src/routes/(guarded)/**, apps/realworld/src/routes/_auth.tsx, apps/realworld/src/modules/**, apps/realworld/test/**]

## Description
Create, update, login, register and settings keep their service calls, push the answer into the map and evict renamed ids; the editor's and settings' Drafts take their initial values from the records.

**Size:** M
**Files:** `apps/realworld/src/routes/(guarded)/editor/_editor.tsx`, `apps/realworld/src/routes/(guarded)/settings.tsx`, `apps/realworld/src/routes/_auth.tsx`, `apps/realworld/src/modules/`, `apps/realworld/test/`

### Approach
- Drift from task 3: the app's own ordering lives in `apps/realworld/src/modules/articles/application/record.ts`; a page replaces the stored article with its loader data on entry unless this viewer wrote it after the previous page was entered. `pushWritten` there is not exported from the articles index yet: export it for the editor's writes instead of a second push path.
- Drift from task 2: on the server `IdentityApi.current` returns the full user, token included. Push Accounts only through task 2's `accountWire` (it copies field by field and drops the token), never as a spread User, and add a test that no pushed Account carries a `token`.
- Editor (`_editor.tsx:46`): after `create`/`update` push the returned article; on update with a new slug evict the old one. The Draft's `src` is the record's atom for an existing article (`useDraft(spec, src)` takes an atom), so an edit page opened from a list shows the pushed values.
- Settings (`settings.tsx:38`): after `update` push the Account; a changed username evicts the old id. Keep the standalone `DraftSpec` because `password` is not a record field.
- Auth (`_auth.tsx`): login and register push the Account; viewer-change eviction is task 7.
- A validation failure shows its existing errors and does not touch the map.

### Investigation targets
**Required**:
- `apps/realworld/src/routes/(guarded)/editor/_editor.tsx`, `settings.tsx`, `src/routes/_auth.tsx`
- `apps/realworld/test/article.test.ts`, `auth.test.ts`, `identity.test.ts` - behavior pins

### Acceptance
- [ ] After a rename, the old slug is gone from the map and the new one is present; same for a username change (named tests)
- [ ] The editor and settings initial values come from the record; a validation failure writes nothing to the map
- [ ] Existing editor, auth and settings tests pass unchanged
- [ ] `pnpm turbo run test typecheck --filter=realworld` and `pnpm --filter realworld check` pass

## Acceptance
- [ ] TBD

## Done summary
Create, update, login, register and settings still make their service calls. On success they push the answer into the map, and a rename evicts the old id. The editor's and the settings page's Drafts are now seeded from the Article and Account records.

### Writes
- **Editor (`_editor.tsx`):** `create` and `update` push their answer through `pushWritten`, which the articles index now exports (drift note from task 3). When an update answers with a new slug, the old slug is evicted. `EditArticlePage` reads the editable loader's article through `useArticle`, so the page entry follows task 3's ordering rule. The Draft's source is `ArticleRecord.atom(slug)`; a new article passes `Option.none()`.
- **Settings (`settings.tsx`):** the page calls `enterAccount(user)`, the Draft's source is `AccountRecord.atom(username)`, and a save pushes the answer. A changed username evicts the old id. The standalone `DraftSpec` stays, because `password` is not a record field.
- **Auth (`_auth.tsx`):** login and register push the Account. Eviction when the viewer changes is left to task 6.
- **Identity application (`identity/application/record.ts`):** two new exports. `pushAccount` pushes only through `accountWire` (drift note from task 2), never a spread User. `enterAccount` pushes a page's loaded account the first time the Store sees it, so a re-render never writes it back over a save's answer.
- Both Draft specs take `Option<record>`, because `useDraft(spec, atom)` hands `create` the atom's value. `None` seeds blanks.

### Tests
`test/article.test.ts`, "editor / with the app Store":
- "the Draft is seeded from the Article record, and a refused save writes nothing to the map": the edit page is prefetched, then a written answer is pushed, then the page is opened, and the form shows the pushed body. A blank title shows its error, and the record is the same object as before.
- "a new title pushes the article under its new slug and evicts the old slug" (AC1)

`test/auth.test.ts`, "the Account record, with the app Store" (`open` takes an optional `store`, as in article.test.ts):
- "register, login and the settings page push the Account through accountWire: no pushed wire carries a token": a spy on `AccountRecord.push` covers the browser pushes and the server render, where `current` answers in process with the token.
- "the settings Draft is seeded from the Account record, and a refused save writes nothing to the map": a pushed bio re-seeds the untouched form, and a save refused for a taken email leaves the record as the same object.
- "a new username pushes the Account under it and evicts the old one; settings reopen seeded from it" (AC1)

Existing editor, auth and settings tests are unchanged and pass. Red check: seven deliberately broken versions each failed their test: a spread Account wire, no username evict, settings seeded from the loader, a push before the call, no slug evict, the editor seeded from the loader article, and no push on login.

### Notes and gaps (nothing added to @sleekstack/model)
- **Account entry has no ordering ticks.** `enterAccount` replaces what the map holds once for each loader result. That is safe only because the settings loader is never prefetched: the header links carry no `loaders`, and every save navigates to a page that loads the account again. A link that prefetches `signedIn` would need the profiles' tick rule.
- **Task 6:** evicting all records while the editor or settings page is shown re-seeds a pristine Draft to blanks, because the record source becomes `None`. An edited Draft keeps its edits. Task 1's advice (evict after the navigation that follows sign-in or sign-out) avoids this.
- **Follow-up, not built:** a settings save does not push or evict the viewer's Profile record, and it does not touch the authors embedded in Article and Comment records. After a rename, a Profile already in the map stays under the old username until it is evicted.
- **Routes:** no change to how a user reaches a feature.
- **Baseline and gates:** baseline green via handoff (verified at 58e276f4; HEAD has moved since only by `.flow/` commits). After the change: 13 test files and 181 tests pass, typecheck passes, `sleekstack check` is clean, and Prettier is clean on the changed files. `pnpm-lock.yaml` is untouched.

stage: impl-review - skipped(config: REVIEW_MODE=none)
Tier: implementer (actual: claude-opus-5-5)
## Evidence
- Commits: 06883050840e87bb18edbe10aa7a95865e5e6d75
- Tests: pnpm turbo run test typecheck --filter=realworld, pnpm --filter realworld check
- PRs: