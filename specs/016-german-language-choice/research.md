# Research: German pages and language choice

## Translate at the point of display

**Decision:** Extend the English source and German Catalogs by Page. Pass translated labels into shared controls. Format counts, plurals and dates with the selected Translator. Map typed failure tags and fields to messages, including Form fallback.

**Rationale:** packages/i18n/src/i18n.ts checks translation keys, plural shapes and variables at load time. apps/realworld/app/article/[slug]/page.tsx still imports formatDate and reuses FollowButton. apps/realworld/modules/shared/form.tsx currently concatenates supplied messages and field names, but postedErrors has only a tag. Both paths need localized fallbacks. Keep the existing detailed English output.

**Alternatives considered:** Replacing substrings in rendered output would alter authored text. Translating RPC results would couple services to the browser language and leave local Draft errors untranslated.

## Save only an explicit action

**Decision:** Use a same-origin POST Controller and a persistent host-only choice cookie. Derive a local return address from the current route. Negotiate only on direct Home entry, before lookup. Keep same-site returns explicit.

**Rationale:** apps/realworld/app/_footer.tsx currently links to the other Home. apps/realworld/middleware.ts already distinguishes direct entry by Sec-Fetch-Site and strips the Locale segment before guarding pages. Its login target currently depends on whether language headers exist; use the actual base when English also gets a header. packages/i18n/src/i18n.ts already ranks positive weights and matches regional tags.

**Alternatives considered:** A GET side effect can save a prefetched link. Browser-only storage cannot guide the first server response. Negotiating every root visit could undo the switch when cookies are blocked.

## Keep preferences out of public content

**Decision:** Keep the switch target independent of stored choice. Send private negotiation redirects and vary direct root responses at the HTTP boundary, not the internal Shared page key.

**Rationale:** packages/start/src/start.ts runs Middleware before page lookup and applies its headers afterward. packages/start/src/pageCache.ts removes cookies for rendering. apps/realworld/test/page-cache.test.ts already reads both rendered buttons and encoded Loaders.

**Alternatives considered:** A cache partition per cookie duplicates the same public content. Writing the cookie on a Shared page also defeats the no-cookie eligibility check.
