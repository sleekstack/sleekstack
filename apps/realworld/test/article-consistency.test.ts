import { makeAtomStore } from '@sleekstack/core'
import { Store } from '@sleekstack/ui'
import { Deferred, Effect, Exit, Option } from 'effect'
import { expect, it, onTestFinished } from 'vitest'
import { Article, ArticleAdapter, loadArticles } from '../modules/articles'

const article = (slug: string, title = slug): Article => ({
  slug,
  title,
  description: 'd',
  body: 'b',
  tagList: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  favorited: false,
  favoritesCount: 0,
  author: { username: 'ann', bio: null, image: null, following: false },
})

function delayed<A>(value: A) {
  const started = Deferred.makeUnsafe<void>()
  const release = Deferred.makeUnsafe<void>()
  return {
    read: Effect.gen(function* () {
      yield* Deferred.succeed(started, undefined)
      yield* Deferred.await(release)
      return value
    }),
    started: Effect.runPromise(Deferred.await(started)),
    release: () => Effect.runSync(Deferred.succeed(release, undefined)),
  }
}

it.each(['edit', 'rename', 'delete'])('%s protects affected slugs from earlier lists and finds', async (operation) => {
  const store = makeAtomStore()
  onTestFinished(() => store.dispose())
  const run = <A, E>(effect: Effect.Effect<A, E, Store>) =>
    Effect.runPromise(Effect.provideService(effect, Store, store))
  const title = (slug: string) => Option.getOrUndefined(store.get(Article.atom(slug)))?.title
  const old = article('old')
  const saved = article(operation === 'rename' ? 'new' : 'old', 'saved')
  await run(Article.acknowledge(old))
  const affected = operation === 'rename' ? ['old', 'new'] : ['old']
  const articles = [...affected.map((slug) => article(slug)), article('other')]
  const list = delayed({ articles, articlesCount: articles.length })
  const loading = run(loadArticles(list.read))
  const finds = [...affected, 'independent'].map((slug) => {
    const reply = delayed(article(slug))
    const unavailable = () => Effect.die('Only find is used in this test')
    const result = run(
      Article.find(slug).pipe(
        Effect.provideService(ArticleAdapter, {
          find: () => reply.read,
          where: unavailable,
          create: unavailable,
          update: unavailable,
          delete: unavailable,
        }),
        Effect.exit,
      ),
    )
    return { ...reply, slug, result }
  })
  await Promise.all([list.started, ...finds.map((f) => f.started)])
  if (operation === 'delete') await run(Article.retire(old.slug))
  else await run(Article.acknowledge(saved, { previous: old.slug }))

  const check = () => {
    expect(title('old')).toBe(operation === 'edit' ? 'saved' : undefined)
    expect(title('new')).toBe(operation === 'rename' ? 'saved' : undefined)
  }
  check()
  list.release()
  await loading
  check()
  expect(title('other')).toBe('other')
  for (const find of finds) {
    find.release()
    const exit = await find.result
    expect(find.slug === 'independent' ? Exit.isSuccess(exit) : Exit.hasInterrupts(exit)).toBe(true)
    check()
  }
  expect(title('independent')).toBe('independent')
  await run(loadArticles(Effect.succeed({ articles: [article('old', 'reused')], articlesCount: 1 })))
  expect(title('old')).toBe('reused')
})
