import { Effect, Layer } from 'effect'
import { ArticlesApi } from 'virtual:sleek/rpc'
import { ArticleAdapter, articleWire } from '../domain/record'

/** The Article record's adapter over `ArticlesApi`: `find` is `get`; writes stay service calls. */
export const ArticleAdapterLive = Layer.effect(
  ArticleAdapter,
  Effect.map(ArticlesApi, (api) => ({
    find: (slug: string) => Effect.map(api.get({ slug }), articleWire),
  })),
)
