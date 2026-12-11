import { Request, sitemap } from '@sleekstack/start'
import { Effect, Option } from 'effect'
import { Viewer } from '../../modules/identity'
import { Articles } from '../../modules/articles/services/articles'

// shortcut: the newest 1000 articles; split into sitemap files (50 000 URLs each at most) once there are more.
const LIMIT = 1000

/** The home page and every article, newest first, for search engines. */
export const GET = () =>
  Effect.gen(function* () {
    const origin = new URL((yield* Request).url).origin
    const { articles } = yield* (yield* Articles).list({ limit: LIMIT, offset: 0 })
    return sitemap([
      { url: `${origin}/`, changeFrequency: 'hourly' },
      ...articles.map((a) => ({
        url: `${origin}/article/${encodeURIComponent(a.slug)}`,
        lastModified: a.updatedAt,
      })),
    ])
  }).pipe(Effect.provideService(Viewer, Option.none()))
