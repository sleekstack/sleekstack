# Research: Locale domains

## Identify the origin before applying rules

**Decision:** Validate the complete mapping at startup. Resolve the incoming authority against that map before redirects, assets and Shared page lookup. Use only a configured origin in the resulting Request. Reuse 005 for rule conditions.

**Rationale:** packages/start/src/node.ts currently accepts one pinned publicOrigin or derives a URL from Host. packages/cli/src/commands.ts passes SLEEK_PUBLIC_ORIGIN to serve. packages/start/src/start.ts runs rule redirects before Middleware. Middleware alone is too late to reject an unknown host or recover a host hidden by the pinned origin.

**Alternatives considered:** Forwarded headers are not an origin registry. Matching hostname suffixes permits unrelated hosts. Running two independent builds would duplicate the deployment logic of 018.

## Separate language from path

**Decision:** Pass a resolved language beside Base through server rendering and browser navigation. Domain pages have an empty Base. Normalize old German URLs once and build switches from the opposite configured origin.

**Rationale:** packages/i18n/src/i18n.ts derives language from Base.slice(1). packages/router/src/base.ts uses Base for local hrefs, and apps/realworld/main.tsx tests only the pathname. Faking a German base on the German host would put the segment back. apps/realworld/app/article/[slug]/_metadata.ts uses one siteUrl today.

**Alternatives considered:** A rewrite to /de alone produces wrong local links and cannot tell the browser how to hydrate an unprefixed page. Negotiating on a mapped host overrides explicit links.

## Keep variants separate but invalidate together

**Decision:** Extend the existing Shared page identity with the configured origin and resolved locale. Keep one neutral path tag across languages, hosts and searches.

**Rationale:** packages/start/src/pageCache.ts currently keys by pathname plus search. packages/cache/src/cache.ts revalidates by page:<pathname>. apps/realworld/modules/articles/services/articles.ts already invalidates Home and affected tags.

**Alternatives considered:** Separate stores per domain complicate publication. Host-only tags leave another language stale. Raw Host in a key would create unbounded, untrusted variants.
