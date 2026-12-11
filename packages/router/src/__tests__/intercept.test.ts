// @vitest-environment jsdom
import { el } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect, Schema } from 'effect'
import { afterEach, expect, it, vi } from 'vitest'
import { loader, type Navigation, Route, router, routes, Slot, startRouter, useLoader } from '../index'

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
const start = async (path: string) => {
  history.replaceState(null, '', path)
  container = document.body.appendChild(document.createElement('div'))
  nav = await startRouter(app, { container, onError: (c) => console.error(c) })
}

it('a navigation from the feed keeps the feed and shows the post in its slot; back closes it', async () => {
  window.scrollTo = vi.fn() as never
  await start('/')
  await nav!.navigate('/post/7')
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
