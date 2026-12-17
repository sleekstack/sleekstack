import { Effect, Layer } from 'effect'
import { ArticlesApi } from 'virtual:sleek/rpc'
import { ArticleAdapter } from '../domain/record'

/** The Record Type's operations use the same Server Service as Forms and other clients. */
export const ArticleAdapterLive = Layer.effect(
  ArticleAdapter,
  Effect.map(ArticlesApi, (api) => ({
    find: (slug) => api.get({ slug }),
    where: api.list,
    create: (input) => api.create(input),
    update: (slug, article) => api.update({ slug, article }),
    delete: (slug) => api.delete({ slug }),
  })),
)
