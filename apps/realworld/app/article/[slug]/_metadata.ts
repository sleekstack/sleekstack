import { type MetadataExport, useLoader } from '@sleekstack/router'
import { Effect } from 'effect'
import { reading } from '../../../modules/shared/loaders'

/** The article's title and description, in the document head and as its Open Graph card; the router makes the URLs absolute. */
export const metadata: MetadataExport<unknown, unknown> = Effect.map(useLoader(reading), ({ article: a }) => {
  const href = `/article/${encodeURIComponent(a.slug)}`
  return {
    title: `${a.title} — Conduit`,
    description: a.description,
    canonical: href,
    openGraph: { title: a.title, type: 'article', image: `${href}/opengraph-image.png` },
  }
})
