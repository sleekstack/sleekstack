import { accessors } from '@sleekstack/start'
import { Effect, Layer, Option, Schema } from 'effect'
import { ArticleAdapter, ArticleSchema } from '..'
import { Viewer } from '../../identity'
import { Articles } from './articles'

const articles = accessors(Articles)

// The service built this Article, so a failed encoding is a bug, not an outcome.
const wire = (article: typeof ArticleSchema.Type) => Effect.orDie(Schema.encodeEffect(ArticleSchema)(article))

/**
 * `Article` on the server: its operations run `Articles` in-process, not the RPC the browser
 * uses. Writes keep the service's rules (ownership, slugs, tags, covers, events, cache).
 */
export default Layer.effect(
  ArticleAdapter,
  Effect.map(Effect.context<Articles>(), (context) => {
    // The adapter contract has no Viewer requirement, so read the caller's; none means anonymous.
    const asCaller = <A, E>(run: Effect.Effect<A, E, Articles | Viewer>) =>
      Effect.flatMap(Effect.serviceOption(Viewer), (viewer) =>
        run.pipe(Effect.provideService(Viewer, Option.flatten(viewer)), Effect.provide(context)),
      )
    return {
      find: (slug) => asCaller(articles.get(slug)).pipe(Effect.flatMap(wire)),
      where: (query) => asCaller(articles.list(query)),
      create: (input) => asCaller(articles.create(input)).pipe(Effect.flatMap(wire)),
      update: (slug, input) => asCaller(articles.update(slug, input)).pipe(Effect.flatMap(wire)),
      delete: (slug) => asCaller(articles.delete(slug)),
    }
  }),
)
