// @vitest-environment jsdom
import { el } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect, Schema } from 'effect'
import { afterEach, expect, it, vi } from 'vitest'
import { loader, type Navigation, onPageShown, Route, router, routes, Slot, startRouter, useLoader } from '../index'

const post = loader(
  'post',
  Schema.String,
  Effect.map(Route, (m) => `post ${m.params.id}`),
)
const table = routes({ feed: '/', post: '/post/:id', about: '/about' })
const app = router({
  table,
  pages: {
    feed: {
      render: () => jsx('main', { children: ['feed', jsx('aside', { children: jsx(Slot, { name: 'modal' }) })] }),
    },
    post: { render: () => Effect.map(useLoader(post), (p) => el('article', {}, p)), loaders: [post] },
    about: { render: () => Effect.succeed(el('p', {}, 'about')) },
  },
  notFound: () => Effect.succeed(el('h1', {}, 'not found')),
  intercepts: [
    {
      path: '/post/:id',
      under: 'feed',
      slot: 'modal',
      page: { render: () => Effect.map(useLoader(post), (p) => el('dialog', {}, p)), loaders: [post] },
    },
  ],
})

let nav: Navigation | undefined
let container: HTMLElement
afterEach(async () => {
  await nav?.dispose()
  container.remove()
})
const start = async (path: string, r = app) => {
  history.replaceState(null, '', path)
  container = document.body.appendChild(document.createElement('div'))
  nav = await startRouter(r, { container, onError: (c) => console.error(c) })
}

it('registers only the intercepted destination and discards a superseded mount', async () => {
  window.scrollTo = vi.fn() as never
  const log: string[] = []
  const shown = (key: string) =>
    onPageShown(
      key,
      Effect.sync(() => void log.push(key)),
    )
  let release!: () => void
  const wait = new Promise<void>((done) => (release = done))
  const entered = vi.fn()
  const modal = () =>
    Effect.gen(function* () {
      const id = (yield* Route).params.id!
      yield* shown(id)
      yield* shown(id)
      if (id === 'slow') {
        entered()
        yield* Effect.promise(() => wait)
      }
      return el('dialog', {}, id)
    })
  await start('/', {
    ...app,
    pages: {
      ...app.pages,
      feed: {
        render: () => Effect.andThen(shown('feed'), jsx(Slot, { name: 'modal' })),
      },
    },
    intercepts: [{ ...app.intercepts![0]!, page: { render: modal } }],
  })
  const late = nav!.navigate('/post/slow')
  await vi.waitFor(() => expect(entered).toHaveBeenCalledOnce())
  const next = nav!.navigate('/post/first')
  release()
  await Promise.all([late, next])
  expect(log).toEqual(['feed', 'first'])
  await nav!.navigate('/')
  await nav!.navigate('/post/first')
  expect(log).toEqual(['feed', 'first', 'feed', 'first'])
})

it('a navigation from the feed keeps the feed and shows the post in its slot; back closes it', async () => {
  window.scrollTo = vi.fn() as never
  const slot = app.intercepts![0]!
  const original = slot.page
  let release!: () => void
  const wait = new Promise<void>((resolve) => (release = resolve))
  const delayed = loader(
    'wait',
    Schema.Void,
    Effect.promise(() => wait),
  )
  await start('/', { ...app, intercepts: [{ ...slot, page: { ...original, loaders: [post, delayed] } }] })
  const feed = container.querySelector('main')
  const visit = nav!.navigate('/post/7')
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(container.querySelector('main')).toBe(feed)
  expect(container.querySelector('dialog')).toBeNull()
  release()
  await visit

  const shown = () => [
    container.querySelector('main')?.firstChild?.textContent,
    container.querySelector('aside')?.textContent,
  ]
  expect([location.pathname, ...shown()]).toEqual(['/post/7', 'feed', 'post 7'])
  history.back()
  await vi.waitFor(() => expect([location.pathname, ...shown()]).toEqual(['/', 'feed', '']))
})

it('a direct load of the post, or a navigation from a page not under the feed, shows the full post page', async () => {
  await start('/post/7')
  expect([container.querySelector('main'), container.querySelector('article')?.textContent]).toEqual([null, 'post 7'])
  await nav!.navigate('/about')
  await nav!.navigate('/post/8')
  expect([container.querySelector('main'), container.querySelector('article')?.textContent]).toEqual([null, 'post 8'])
})
