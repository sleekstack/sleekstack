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
TBD

## Evidence
- Commits:
- Tests:
- PRs:
