# Interface: German pages and language choice

## Entry and switching

- In segment mode direct GET / (Sec-Fetch-Site: none, or absent on an otherwise unmarked direct request) negotiates before Shared page access. A same-site link or switch return to / is explicit English. A German decision returns 302 to /de with the original search and private, no-store. English renders directly. Keep negotiated root responses out of downstream shared caches while retaining internal anonymous reuse; merge Vary for Cookie, Accept-Language and Sec-Fetch-Site on root responses.
- Render a same-origin footer form. POST /language accepts URL-encoded locale and returnTo, the current neutral Page path plus search. Validate with Schema before handling. Accept only en or de and a local rooted path; reject authorities, backslashes, controls, fragments, invalid escapes and non-Page targets with 400. Keep the existing cross-site write refusal. Do not accept a destination origin.
- On success send 303, Cache-Control: private, no-store and Set-Cookie: conduit_lang=de; Max-Age=31536000; Path=/; HttpOnly; SameSite=Lax (en for English, Secure on HTTPS). Build Location with withBase exactly once. Example: /de/article/test?ref=x switches to /article/test?ref=x. The same-site 303 to English Home must bypass negotiation even without cookie storage; when the POST lacks fetch metadata, append the reserved __sleek_lang=en marker to the root destination. Treat it as explicit English, omit it from the routed search and cache identity, and preserve all other query pairs. Never set the choice on the final Page.

## Rendering

Use Content-Language en or de and matching document lang. Preserve Base on Link, task redirects, login and Form fallback. Reuse the same translated article controls inside the Intercepting route. Check errors, empty states, accessible labels, My articles, upload and Saved draft feedback. Preserve English behavior and authored text. A switch is a document load, not a browser-only locale mutation.

## Shared page agreement with 020, 021 and 022

Use one anonymous variant per configured origin, resolved locale and localized pathname plus ordered query. Encode the tuple without delimiter collisions. Ignore fragments, preference cookies and request-supplied host overrides. Tag every variant with page and page:<locale-neutral pathname> without query. For example, revalidatePath('/tag/travel') drops all languages, origins and searches for that tag.

Check Session presence before any Shared page read or write. Render those requests separately with Cache-Control: private, no-store. Render public work and revalidation with fresh anonymous services and no cookies or authorization. Share only a complete successful 200 without Set-Cookie, with matching HTML, Metadata and encoded Loader data. Invalidation wins over unfinished work. 020 refreshes per variant, 021 commits only completed streams, and 022 consumes only current selected public copies.
