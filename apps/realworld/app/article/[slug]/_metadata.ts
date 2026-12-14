import { Locale, type MetadataExport, useLoader } from '@sleekstack/router'
import { Effect } from 'effect'
import { reading } from '../../../modules/shared/loaders'
import { siteUrl } from '../../../modules/shared/site'

/** The article's title and description, in the document head and as its Open Graph card, linked by absolute URLs. */
export const metadata: MetadataExport<unknown, unknown> = Effect.gen(function* () {
  const { article: a } = yield* useLoader(reading)
  const origin = yield* siteUrl(yield* Locale)
  const href = `${origin}/article/${encodeURIComponent(a.slug)}`
  return {
    title: `${a.title} — Conduit`,
    description: a.description,
    canonical: href,
    openGraph: { title: a.title, type: 'article', url: href, image: `${href}/opengraph-image.png` },
  }
})
