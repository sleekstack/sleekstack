import { el } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect } from 'effect'
import { expect, it } from 'vitest'
import { absoluteUrl, HEAD_HEADER, handle, MetadataHead, Route, router, routes } from '../index'

const page = {
  render: () =>
    jsx('main', {
      children: jsx(MetadataHead, {
        metadata: { canonical: '/article/a', openGraph: { image: '/article/a/card.png' } },
      }),
    }),
}
const titled = {
  render: () =>
    jsx(MetadataHead, {
      metadata: function* () {
        const { params } = yield* Route
        return { title: `Tag ${params['tag']}` }
      },
    }),
}
const r = router({
  table: routes({ article: '/article/:slug', tag: '/tag/:tag' }),
  pages: { article: page, tag: titled },
  notFound: () => Effect.succeed(el('p', {}, 'missing')),
})
const head = async (request: string, opts: Parameters<typeof handle>[2] = {}) =>
  decodeURIComponent((await handle(r, new Request(request), opts)).headers.get(HEAD_HEADER)!)

it('resolves local Metadata URLs against the site origin and base; og:url defaults to canonical', async () => {
  const configured = await head('http://internal:3000/de/article/a', { base: '/de', origin: 'https://site.example' })
  expect(configured).toContain('<link rel="canonical" href="https://site.example/de/article/a">')
  expect(configured).toContain('<meta property="og:url" content="https://site.example/de/article/a">')
  expect(configured).toContain('<meta property="og:image" content="https://site.example/de/article/a/card.png">')
  expect(await head('http://own.test/article/a')).toContain('href="http://own.test/article/a"')
})

it('reads a `function*` metadata export as Effect.gen runs it', async () => {
  expect(await head('http://own.test/tag/effect')).toContain('<title>Tag effect</title>')
})

it('leaves an absolute or protocol-relative URL as it is', async () => {
  const run = (path: string) => Effect.runPromise(absoluteUrl(path))
  expect(await run('https://other.example/x')).toBe('https://other.example/x')
  expect(await run('//cdn.example/x')).toBe('//cdn.example/x')
  expect(await run('/x')).toBe('/x')
})
