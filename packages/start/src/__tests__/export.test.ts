import { loader, router, routes, useLoader } from '@sleekstack/router'
import { el, Pending } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect, Option, Schema } from 'effect'
import { expect, it, vi } from 'vitest'
import { Cookies, type PageStore, Request as Incoming, start } from '../index'
import { inDocument } from '../node'

vi.mock('../discovered', () => ({ default: { controllers: [] } }))
const origin = 'https://x.test'
it('selects only enumerated anonymous Pages with a fresh settled transfer and no refresh ownership', async () => {
  const requests: Request[] = []
  let cookie = false
  const feed = loader(
    'feed',
    Schema.Array(Schema.String),
    Effect.gen(function* () {
      requests.push(yield* Incoming)
      if (cookie) yield* (yield* Cookies).set('sid', 'secret')
      return [] as string[]
    }),
  )
  const store: PageStore = {
    get: () => Effect.die('cache hit'),
    set: () => Effect.die('write'),
    pageVersions: {
      read: (variant, tags) =>
        Effect.succeed({
          copy: Option.some('stale'),
          revision: { variant, pathTag: tags[1]!, global: 0, path: 0, sequence: 0 },
        }),
      commit: () => Effect.die('write'),
      publish: (_, rename) => Effect.succeed(rename() ? [] : 'write-failed'),
    },
  }
  const site = start({
    bases: ['/de'],
    pageCache: { origin, prerenderLocales: { en: '', de: '/de' }, sessions: ['sid'], cache: Effect.succeed(store) },
    middleware: (req) =>
      Effect.succeed(new URL(req.url).pathname === '/settings' ? new Response(null, { status: 403 }) : undefined),
    router: router({
      table: routes({ tag: '/tag/:tag', settings: '/settings' }),
      pages: {
        settings: { staticParams: Effect.die('guarded enumeration'), render: () => Effect.die('guarded') },
        tag: {
          staticParams: Effect.succeed([{ tag: 'empty' }, { tag: 'other' }]),
          loaders: [feed],
          deferred: [feed],
          render: () =>
            jsx(Pending, {
              stream: true,
              fallback: 'loading',
              children: Effect.map(useLoader(feed), (rows) => el('p', {}, `rows:${rows.length}`)),
            }),
        },
      },
      notFound: () => Effect.die('missing'),
    }),
  })
  const { pages } = await site.prepareExport(origin, [
    '/de/tag/empty',
    '/settings',
    '/tag/:tag',
    '/tag/missing',
    '/tag/other?q',
    '/unknown',
  ])
  expect(pages).toMatchObject([
    { status: 'prepared', neutralPath: '/tag/empty' },
    { reason: 'guarded' },
    { reason: 'dynamic' },
    { reason: 'unprepared' },
    { reason: 'query' },
    { reason: 'unknown' },
  ])
  expect(requests).toHaveLength(1)
  expect([...requests[0]!.headers]).toEqual([])
  const page = pages[0]!
  if (page.status !== 'prepared') throw Error('missing')
  const html = await inDocument(page.response, '<html><head></head><body><div id="app"></div></body></html>').text()
  expect(html).toContain('lang="de"')
  expect(html).toContain('rows:0')
  expect(html).toContain('data-sleek-hydrate')
  expect(html).not.toContain('loading')
  cookie = true
  expect((await site.prepareExport(origin, ['/tag/empty'])).pages).toMatchObject([
    { status: 'incomplete', reason: 'private' },
  ])
})
