// @vitest-environment jsdom
import { el } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect, Schema } from 'effect'
import { expect, it, vi } from 'vitest'
import {
  handle,
  HEAD_HEADER,
  loader,
  MetadataHead,
  Route,
  router,
  Slot,
  startRouter,
  useLoader,
  withPageRewrite,
} from '../index'

const data = loader(
  'main',
  Schema.String,
  Effect.map(Route, (r) => `main:${r.params.id}`),
)
const side = function* () {
  const { params, search } = yield* Route
  return el('aside', {}, `${params.tag}:${params.id}:${search}:${yield* useLoader(data)}`)
}
const app = router({
  table: { '/(home)/blog/[id]': '/blog/:id', home: '/', other: '/other' },
  pages: {
    '/(home)/blog/[id]': {
      loaders: [data],
      render: () =>
        jsx('main', {
          children: [
            jsx(Slot, {
              owner: '(home)/blog/layout.ts',
              name: 'side',
              candidates: [{ path: '/blog/:tag', component: side }],
            }),
            Effect.map(Route, (r) => el('p', {}, `${r.params.id}:${r.params.tag}`)),
            jsx(MetadataHead, { metadata: Effect.map(Route, (r) => ({ title: `Page ${r.params.id}` })) }),
          ],
        }),
    },
    home: {
      render: () =>
        jsx('main', {
          children: [
            jsx(Slot, { name: 'empty' }),
            jsx(Slot, {
              name: 'side',
              fallback: () => jsx('i', { children: 'default' }),
              candidates: [{ path: '/missing', component: side }],
            }),
          ],
        }),
    },
    other: { render: () => Effect.succeed(el('main', {}, 'outside')) },
  },
  notFound: () => Effect.succeed(el('p', {}, 'missing')),
})

it('scopes decoded parameters and search to a rewritten Slot without changing the main loader key or Page', async () => {
  const target = new URL('http://localhost/de/blog/a%2Fb?q=1')
  const response = await handle(app, new Request(target), { base: '/de' })
  expect(decodeURIComponent(response.headers.get(HEAD_HEADER)!)).toContain('<title>Page a/b</title>')
  const html = await withPageRewrite(response, target, '/de').text()
  expect(html).toContain('<aside>a/b:undefined:?q=1:main:a/b</aside><p>a/b:undefined</p>')
  history.replaceState(null, '', '/de/alias')
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = html
  const aside = container.querySelector('aside')
  window.scrollTo = vi.fn()
  const nav = await startRouter(app, { container })
  try {
    expect(container.querySelector('aside')).toBe(aside)
    await nav.navigate('/')
    expect(container.textContent).toBe('default')
    await nav.navigate('/other')
    expect(container.textContent).toBe('outside')
    await nav.navigate('/missing')
    expect(container.textContent).toBe('missing')
  } finally {
    await nav.dispose()
    container.remove()
  }
})

it('overrides only the intercept owner and retains the other Slot on the original match', async () => {
  const slot = (owner: string) =>
    jsx(Slot, {
      owner,
      name: 'side',
      candidates: [
        {
          path: '/feed/:tag',
          component: () => Effect.map(Route, (r) => el('aside', {}, `${owner}:${r.params.tag}${r.search}`)),
        },
      ],
    })
  const r = router({
    table: { '/(group)/feed/[tag]': '/feed/:tag', article: '/article/:slug' },
    pages: {
      '/(group)/feed/[tag]': {
        render: () => jsx('main', { children: [slot('layout.ts'), slot('(group)/layout.ts')] }),
      },
      article: { render: () => jsx('article', { children: 'full' }) },
    },
    intercepts: [
      {
        owner: '(group)/layout.ts',
        under: '/(group)',
        slot: 'side',
        path: '/article/:slug',
        page: { render: () => Effect.map(Route, (r) => el('aside', {}, r.params.slug!)) },
      },
    ],
    notFound: app.notFound,
  })
  window.scrollTo = vi.fn()
  history.replaceState(null, '', '/feed/travel?q=x')
  const container = document.body.appendChild(document.createElement('div'))
  const nav = await startRouter(r, { container })
  const sides = () => Array.from(container.querySelectorAll('aside'), (e) => e.textContent)
  try {
    expect(sides()).toEqual(['layout.ts:travel?q=x', '(group)/layout.ts:travel?q=x'])
    await nav.navigate('/article/story')
    expect(sides()).toEqual(['layout.ts:travel?q=x', 'story'])
    history.back()
    await vi.waitFor(() => expect(sides()).toEqual(['layout.ts:travel?q=x', '(group)/layout.ts:travel?q=x']))
  } finally {
    await nav.dispose()
    container.remove()
  }
})

it('does not make a Slot-only address a destination', async () => {
  const response = await handle(app, new Request('http://localhost/missing'))
  expect(response.status).toBe(404)
  expect(await response.text()).not.toContain('<aside>')
  expect(await (await handle(app, new Request('http://localhost/'))).text()).toContain('<main><i>default</i></main>')
})
