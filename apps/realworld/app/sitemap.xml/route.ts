import { Request, sitemapIndex } from '@sleekstack/start'
import { Effect } from 'effect'
import { PER_SITEMAP, sitemapPage } from '../../modules/articles/services/sitemap'

/** The sitemap index for search engines: one sitemap file per page of articles, the first with the home page. */
export const GET = () =>
  Effect.gen(function* () {
    const origin = new URL((yield* Request).url).origin
    const { articlesCount } = yield* sitemapPage(0)
    const files = Math.max(1, Math.ceil(articlesCount / PER_SITEMAP))
    return sitemapIndex(Array.from({ length: files }, (_, n) => ({ url: `${origin}/sitemap/${n}.xml` })))
  })
