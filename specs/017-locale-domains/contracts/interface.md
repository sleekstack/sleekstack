# Interface: configured Locale domains

## Deployment

Extend the 018 public declaration with PUBLIC_CONDUIT_DE_URL. The selected PUBLIC_CONDUIT_URL is English. A configured German value enables domain mode. Validate the pair before listening. Supply the immutable mapping to start, serve and the browser through the same deployment snapshot. Do not set the single SLEEK_PUBLIC_ORIGIN pin with a domain map. Reject that combination before listening. The map replaces the single transport pin, not the public declaration checks. In domain mode the proxy must preserve the public authority. Require an exact configured authority including port, ignore forwarded host values and reject conflicting absolute request targets. Reject missing or unknown hosts with 400, no Location and no Shared page access. Check both the Node entry and direct app.fetch.

## Request order and examples

1. Resolve the trusted origin before 005 and before serving files. Retain cross-site write checks. For Page GET or HEAD, /de or /de/... on either allowed host issues one 308 to the German origin with the segment removed and search intact. Do not treat /details as German. Reject ambiguous repeated segments or unsafe path forms instead of following a chain.
2. Apply 005 rules to the original accepted address. Only de.conduit.test maps /articles/test?ref=x&tag=a&tag=b to /article/test?ref=x&tag=a&tag=b with 308. Local redirects stay on that host. Run guarded Middleware and the signedIn Loader. Both hosts send signed-out Settings to /login.
3. Provide the mapped locale to messages.use independently of Base, with the old Base fallback when unset. Emit matching Content-Language and document lang. Local links stay unprefixed. Derive canonical and Open Graph URLs from the configured origin. Hydrate with the same resolved language.
4. In domain mode replace the segment-mode preference form with a document link using hreflang to the opposite configured origin plus neutral path and original search. Do not transfer credentials or rely on cross-origin form posts. The explicit host wins on every visit. Without the map restore 016 unchanged, including /de/login.

## Shared page agreement with 020, 021 and 022

Foundation must enforce and test isolation before enabling domain mode. Require a complete resolved tuple before shared access. Otherwise bypass sharing, never fall back to a legacy path-only key. Bind anonymous revalidation to the same trusted address. Segment mode remains unchanged.

Use one anonymous variant per configured origin, resolved locale and localized pathname plus ordered query. Encode the tuple without delimiter collisions. Ignore fragments, preference cookies and request-supplied host overrides. Tag every variant with page and page:<locale-neutral pathname> without query. For example, revalidatePath('/tag/travel') drops all languages, origins and searches for that tag.

Check Session presence before any Shared page read or write. Render those requests separately with Cache-Control: private, no-store. Render public work and revalidation with fresh anonymous services and no cookies or authorization. Share only a complete successful 200 without Set-Cookie, with matching HTML, Metadata and encoded Loader data. Invalidation wins over unfinished work. 020 refreshes per variant, 021 commits only completed streams, and 022 consumes only current selected public copies.
