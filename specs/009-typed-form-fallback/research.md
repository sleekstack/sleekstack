# Research: typed Form fallback

## Field decoding

**Decision:** Build a checked tree of named strings, then decode with the registered input Schema and collect all issues. Both feedback stories need reliable paths before rendering, so implement this decoder in Foundation. US3 supplies explicit Effect Schema codecs in package tests, not a second decoder.

**Rationale:** `packages/start/src/wire.ts` currently assigns the last value in `fieldsOf` and decodes once in `formEndpoint`. `packages/ui-vite/src/server-services.ts` already prints Schema references. A conversion belongs on the reference, not on all RPC numbers. `apps/realworld/app/_auth.tsx` posts ordinary strings.

**Alternatives considered:** Implicit conversion changes `007`; last-value wins hides duplicates. TanStack Form manages client interaction, not native POST decoding or redirects.

## Safe reasons

**Decision:** Produce path and reason at the check that fails. Add optional structured reasons to Conduit validation failures while retaining the existing message map for REST and scripted consumers.

**Rationale:** `apps/realworld/errors.ts` reports blank fields; `apps/realworld/modules/identity/services/identity.ts` checks both taken fields, maps unique conflicts and throttles before validation. Only these checks know the reason without parsing text. `apps/realworld/app/api/_defaults.ts` sends only the message map.

**Alternatives considered:** A second registration query races the first. Forwarding Schema messages can echo passwords.

## Return to the form

**Decision:** Opt registration into short-lived, single-use feedback bound to an opaque attempt id and a separate HttpOnly cookie. Keep the existing tag redirect for unconfigured forms.

**Rationale:** `apps/realworld/modules/shared/form.tsx` reads a public query tag; `apps/realworld/test/no-script.test.ts` expects the login tag. Registration precedes a Session. `packages/start/src/services.ts` can set and delete cookies, and `packages/start/src/start.ts` controls page rendering and cache selection.

**Alternatives considered:** A cookie alone can mark an unrelated fresh form. A query alone transfers feedback to another visitor. A bounded process-local store fits the local server; restart or eviction returns a clean form, not stale data.
