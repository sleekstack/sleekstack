---
satisfies: [R3]
---
# fn-72-realworld-on-record-types.4 realworld: profile, byline follow and comments from the map

Touches: [apps/realworld/src/routes/profile/**, apps/realworld/src/routes/article/**, apps/realworld/src/modules/identity/**, apps/realworld/src/modules/comments/**, apps/realworld/src/pages/loaders.ts, apps/realworld/test/**]

## Description
The profile header, the byline and the comments read Profile and Comment records, so following an author updates both views and a posted comment appears from the map.

**Size:** M
**Files:** `apps/realworld/src/routes/profile/_profile.tsx`, `apps/realworld/src/routes/article/[slug].tsx`, `apps/realworld/src/modules/identity/`, `apps/realworld/src/modules/comments/`, `apps/realworld/src/pages/loaders.ts`, `apps/realworld/test/`

### Approach
- Drift from task 2: Article and Comment keep an embedded `author` (no `ref`), so an Article record's `author.following` goes stale after a follow. The byline and the profile header must both read `ProfileRecord.atom(author.username)` (push the author of each article and comment into it), not the embedded author.
- Push the loader's profile and every comment into the map; render the follow button, byline and header from `Profile` records; after `follow`/`unfollow` push the answer (`_profile.tsx:29`).
- Comments: push the list's items; a posted or deleted comment is a service call followed by `push` or `evict` of that id; the list order stays the loader's (newest first), as records have no list.
- Relationships (`related`) only if task 2 chose `ref` for authors; otherwise skip.

### Investigation targets
**Required**:
- `apps/realworld/src/routes/profile/_profile.tsx` and `article/[slug].tsx` - follow and comment wiring
- `apps/realworld/test/comments.test.ts`, `feed.test.ts` - existing behavior pins

### Acceptance
- [ ] Following on the profile updates the byline on the article page and the reverse, without a refetch (named test)
- [ ] A posted comment appears and a deleted comment disappears; a failed write changes nothing
- [ ] Existing comments and profile tests pass unchanged
- [ ] `pnpm turbo run test typecheck --filter=realworld` and `pnpm --filter realworld check` pass

## Acceptance
- [ ] TBD

## Done summary
TBD

## Evidence
- Commits:
- Tests:
- PRs:
