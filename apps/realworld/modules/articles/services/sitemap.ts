import { Effect, Option } from 'effect'
import { Viewer } from '../../identity'
import { Article } from '..'

/** Articles per sitemap file: one page of `Article.where`, far below a file's 50 000 URLs. */
export const PER_SITEMAP = 100

/** The `n`th sitemap file's articles, newest first, as anyone sees them, with the count of every article. */
export const sitemapPage = (n: number) =>
  Effect.provideService(Article.where({ limit: PER_SITEMAP, offset: n * PER_SITEMAP }), Viewer, Option.none())
