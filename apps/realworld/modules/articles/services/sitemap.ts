import { Effect, Option } from 'effect'
import { Viewer } from '../../identity'
import { Articles } from './articles'

/** Articles per sitemap file: one page of `Articles.list`, far below a file's 50 000 URLs. */
export const PER_SITEMAP = 100

/** The `n`th sitemap file's articles, newest first, as anyone sees them, with the count of every article. */
export const sitemapPage = (n: number) =>
  Effect.gen(function* () {
    return yield* (yield* Articles).list({ limit: PER_SITEMAP, offset: n * PER_SITEMAP })
  }).pipe(Effect.provideService(Viewer, Option.none()))
