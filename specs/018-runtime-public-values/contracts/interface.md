# Interface: Runtime Public variables

## Operator contract

Proposed SLEEK_RUNTIME_PUBLIC=PUBLIC_CONDUIT_URL selects the runtime PUBLIC_CONDUIT_URL. Without selection, the explicit import.meta.env build value wins for both Mail and browser use. Runtime selection does not erase build literals from assets. Do not change Vite envPrefix or its browser checks. Treat SLEEK_PUBLIC_ORIGIN as transport configuration, never a publication instruction. When a pinned transport origin is present require agreement with the effective public origin for Conduit. Document updating or removing an old Docker pin. Other apps retain their existing serve defaults.

## Framework and Conduit

- Add a server-side resolver in @sleekstack/start taking declarations and Effect Config selection. Return an Effect with typed configuration failure or a read-only snapshot. Resolve once before serve and before worker or CLI Mail work. Provide the same effective origin to conduitConfig.url and the shared site URL reader. Never use an incoming Host as a fallback.
- Pass only the selected record to inDocument through optional app configuration in both dev and production. For Page responses insert one script of type application/json marked data-sleek-public before the browser entry, outside the mount. Omit for empty selection. Escape less-than, ampersand and line separators as JSON Unicode escapes. Reject unexpected keys or malformed data before hydration. No environment object, executable script, configuration endpoint or extra fetch.
- Read the decoded values via a browser-safe Layer before startRouter. Merge only declared keys over build defaults. Use the same effective origin for /reset-password/<token>, article canonical and og:url, and /article/<slug>/opengraph-image.png. Keep local navigation on the deployment and preserve paths. Never put tokens into public configuration.
- Fail startup with a nonzero exit and key-only diagnostic on invalid selection. Verify both stdout and stderr. Existing apps without declarations need no new options.

## Shared page agreement with 020, 021 and 022

Use one anonymous variant per configured origin, resolved locale and localized pathname plus ordered query. Encode the tuple without delimiter collisions. Ignore fragments, preference cookies and request-supplied host overrides. Tag every variant with page and page:<locale-neutral pathname> without query. For example, revalidatePath('/tag/travel') drops all languages, origins and searches for that tag.

Check Session presence before any Shared page read or write. Render those requests separately with Cache-Control: private, no-store. Render public work and revalidation with fresh anonymous services and no cookies or authorization. Share only a complete successful 200 without Set-Cookie, with matching HTML, Metadata and encoded Loader data. Invalidation wins over unfinished work. 020 refreshes per variant, 021 commits only completed streams, and 022 consumes only current selected public copies.
