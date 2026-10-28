---
satisfies: [R2]
---
# fn-72-realworld-on-record-types.2 realworld: Profile, Account and Comment records and adapters

Touches: [apps/realworld/src/modules/identity/**, apps/realworld/src/modules/comments/**, apps/realworld/src/layers.ts, apps/realworld/test/**]

## Description
The remaining record types and their adapters, following the pattern task 1 set.

**Size:** M
**Files:** `apps/realworld/src/modules/identity/domain/` (Profile and Account records), `apps/realworld/src/modules/identity/index.ts`, `apps/realworld/src/modules/comments/domain/` (Comment record), the adapter files under each module's `infrastructure/`, `apps/realworld/src/layers.ts`, `apps/realworld/test/records.test.ts`

### Approach
- Profile: `find(username)` through the existing profile read of `IdentityApi` (check the method name in `server/identity-api.rpc.ts`). Account: `find(username)` answers `IdentityApi.current()` when the username matches and fails not-found otherwise; the token never reaches the browser (`Account` omits it).
- Comment: id is the number as a string; the adapter's `find` and `save` fail as defects (no single-comment endpoint); the records are filled by `push` only.
- Relationships: Article's `author` and Comment's `author` can be `ref` to Profile if the wire form carries the username; decide in this task whether to use `ref` or keep the embedded Profile, and record why in a one-line comment.
- Provide the adapters from `src/layers.ts` beside task 1's.

### Investigation targets
**Required**:
- `apps/realworld/server/identity-api.rpc.ts` and `comments-api.rpc.ts` - the methods the adapters call
- `apps/realworld/src/modules/identity/domain/model.ts`, `comments/domain/model.ts` - the Schemas
- task 1's files - the pattern

### Acceptance
- [ ] Account `find` with another username fails not found; a Comment adapter call is a defect; a service failure is the adapter's typed failure (named tests)
- [ ] The token is absent from every Account record
- [ ] `pnpm turbo run test typecheck --filter=realworld` and `pnpm --filter realworld check` pass

## Acceptance
- [ ] TBD

## Done summary
Profile, Account and Comment are now Record Types, with adapters over the Server Service Tags, and `AppLive` (`src/layers.ts`) provides them next to the Article adapter.

- **Profile** (id = username): `identity/domain/record.ts`. Its adapter is `ProfileAdapterLive` in `identity/infrastructure`, and its `find` is `IdentityApi.profile`.
- **Account** (id = username): `AccountAdapterLive`'s `find` is `IdentityApi.current` when the username matches. For any other username it fails with the app's `NotFound` (`resource: 'account'`). `accountWire` builds the wire one field at a time. In process, `current` returns the full `User` with its token, and that wire is what `remember` stores and a `queryOf` cache entry holds. Schema decode already strips the token from the record.
- **Comment** (id = the number as a string): `comments/domain/record.ts`. It is filled by `push`. `CommentAdapterLive` calls nothing, and both `find` and `save` are defects.
- **Relationships:** Article and Comment keep the embedded author rather than a `ref`. A one-line comment on `ProfileRecord` gives the reason: the wire carries the author whole, so a `ref` would split every push in two.
- **Exports:** the module indexes export `ProfileRecord`, `AccountRecord` and `CommentRecord`. The wire helpers stay inside their modules, as `articleWire` does.

### Tests (`apps/realworld/test/records.test.ts`, "the Profile, Account and Comment records")
- "Profile find goes through IdentityApi.profile: id is the username, and an unknown username fails typed NotFound"
- "Account find answers the signed-in user only: another username fails NotFound, an anonymous viewer the typed Unauthorized"
- "the token is absent from every Account record: neither the adapter wire nor the record keeps the one current carries" (`current` is stubbed to answer with a token, as it does in process)
- "a Comment is filled by push, its id the number as a string; every Comment adapter call is a defect"
- Red check: three deliberately broken versions (a spread `accountWire`, no username check, a typed Comment failure) each failed the matching test.

### Gaps and notes for later tasks (nothing added to @sleekstack/model)
- **Model gap:** `defineRecord` rejects an adapter whose error type is `never`. The Tag is invariant, and the constraint is `RecordAdapter<W, any, any>`, but `any` is not assignable to `never`. `CommentAdapter` therefore declares `unknown`, with a one-line note.
- **Task 4:** with the author embedded, an Article record's `author.following` goes stale after a follow. The byline and the profile header should both read `ProfileRecord.atom(author.username)`, pushing the embedded author while the map has none (the `useArticle` pattern). `profileWire` is ready for that push. Comments render their `author` the same way.
- **Task 5:** push the Account from login, register and settings through `accountWire`, never as a spread `User`.

Baseline: green via handoff (verified at 7f064502; HEAD has moved since only by `.flow/` commits). After the change, the 13 test files and 168 tests pass, typecheck passes, `sleekstack check` is clean and Prettier is clean. `pnpm-lock.yaml` is untouched.

stage: impl-review - skipped(config: REVIEW_MODE=none)
Tier: implementer (actual: claude-opus-5-5)
## Evidence
- Commits: 1274981ac24bbcd8e70887701adce03e94e3dcda
- Tests: pnpm turbo run test typecheck --filter=realworld, pnpm --filter realworld check
- PRs: