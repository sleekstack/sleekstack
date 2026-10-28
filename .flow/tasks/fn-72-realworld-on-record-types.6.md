---
satisfies: [R6, R8]
---
# fn-72-realworld-on-record-types.6 realworld: evict every record when the viewer changes, architecture rules

Touches: [apps/realworld/src/routes/_auth.tsx, apps/realworld/src/routes/_layout.tsx, apps/realworld/src/modules/**, apps/realworld/src/layers.ts, apps/realworld/test/**]

## Description
Sign-in, sign-out and register clear the map, and the architecture tests learn the new layout.

**Size:** S
**Files:** `apps/realworld/src/routes/_auth.tsx`, `apps/realworld/src/routes/_layout.tsx` (sign-out), `apps/realworld/src/modules/*/index.ts`, `apps/realworld/test/architecture.test.ts`, `apps/realworld/test/records.test.ts`

### Approach
- Drift from task 5: if every record is evicted while the editor or settings page is open with an untouched form, the form goes blank: evict after the navigation (already noted). Saving settings does not update or evict the user's own Profile record: after a username change an old Profile record stays under the old name; evict it (and push the new Profile) where settings saves, or note why it is harmless.
- Drift from task 4: comments render from Comment records, so evicting every record while the article page is on screen blanks its comments until the next navigation; evict after the sign-in/out navigation (already noted). The identity and comments modules hold their own copy of task 3's ordering rule (`modules/identity/application/record.ts`, `modules/comments/application/record.ts`); clear their write timestamps in the same helper.
- Drift from task 3: evicting a record does not clear its write timestamp in `record.ts`; the view then falls back to the loader or list value, which is correct. Clear the timestamps too if it stays simple.
- Drift from task 1: evict AFTER the sign-in/out navigation settles. If the article page is still showing when records are evicted, it refills from the old viewer's loader data.
- One helper that evicts every record type's ids (the model layer has `evict(id)` per record; if no clear-all exists, iterate the known ids; do not add a model feature, note the gap in the spec instead). Call it on sign-in, sign-out and register, after the answer is pushed.
- A failed login evicts nothing.
- Extend `architecture.test.ts` for records in domain, adapters in infrastructure, composition only in `layers.ts`, as the existing rules phrase it.

### Investigation targets
**Required**:
- `apps/realworld/src/routes/_layout.tsx`, `_auth.tsx` - sign-out and sign-in
- `apps/realworld/test/architecture.test.ts` - the rules to extend

### Acceptance
- [ ] After sign-out the same article renders `favorited: false` and `following: false`; after sign-in the previous viewer's flags are gone (named tests)
- [ ] A failed login leaves the map unchanged
- [ ] Architecture tests cover the new modules; `pnpm turbo run test typecheck --filter=realworld` and `pnpm --filter realworld check` pass

## Acceptance
- [ ] TBD

## Done summary
TBD

## Evidence
- Commits:
- Tests:
- PRs:
