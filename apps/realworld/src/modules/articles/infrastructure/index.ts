import { Effect, Layer } from 'effect'
import { ArticlesApi } from 'virtual:sleek/rpc'
import { ArticleAdapter, articleWire } from '../domain/record'

/** The Article record's adapter over `ArticlesApi`: `find` is `get`. A save is a defect: writes stay service calls. */
export const ArticleAdapterLive = Layer.effect(
  ArticleAdapter,
  Effect.map(ArticlesApi, (api) => ({
    find: (slug: string) => Effect.map(api.get({ slug }), articleWire),
    save: () => Effect.dieMessage('an article is saved through ArticlesApi, not commit'),
  })),
)
