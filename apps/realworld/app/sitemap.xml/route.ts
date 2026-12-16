import { absoluteUrl, sitemapIndex } from '@sleekstack/start'
import { Effect } from 'effect'
import { PER_SITEMAP, sitemapPage } from '../../modules/articles/services/sitemap'

/** The sitemap index for search engines: one sitemap file per page of articles, the first with the home page. */
export const GET = () =>
  Effect.gen(function* () {
    const { articlesCount } = yield* sitemapPage(0)
    const files = Math.max(1, Math.ceil(articlesCount / PER_SITEMAP))
    const urls = yield* Effect.forEach(
      Array.from({ length: files }, (_, n) => `/sitemap/${n}.xml`),
      absoluteUrl,
    )
    return sitemapIndex(urls.map((url) => ({ url })))
  })
