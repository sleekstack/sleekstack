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
TBD

## Evidence
- Commits:
- Tests:
- PRs:
