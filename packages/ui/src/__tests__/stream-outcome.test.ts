// @vitest-environment jsdom
import { Deferred, Effect, Layer } from 'effect'
import { expect, it, vi } from 'vitest'
import { Head, hydrateMount, Pending, renderToStream, Transfer } from '../index'
import { jsx } from '../jsx-runtime'

it('finishes once after nested swaps and transfer, with one final head after hydration', async () => {
  const gate = Effect.runSync(Deferred.make<void>())
  const onOutcome = vi.fn()
  const metadata = (value: string) =>
    jsx(Head, {
      children: [
        jsx('title', { children: value }),
        jsx('meta', { name: 'description', content: value }),
        jsx('link', { rel: 'canonical', href: '/' + value }),
        ...['title', 'description', 'url', 'image'].map((key) =>
          jsx('meta', { property: `og:${key}`, content: value }),
        ),
      ],
    })
  const app = jsx(Pending, {
    stream: true,
    fallback: 'wait',
    children: jsx(Pending, {
      stream: true,
      fallback: metadata('waiting'),
      children: Effect.andThen(Deferred.await(gate), metadata('River')),
    }),
  })
  const layer = Layer.succeed(Transfer, { dehydrate: () => ({ feed: 'River' }), hydrate: () => {} })
  const stream = await renderToStream(app, { layer, onOutcome })
  expect(onOutcome).not.toHaveBeenCalled()
  Effect.runSync(Deferred.succeed(gate, undefined))
  const html = await new Response(stream.pipeThrough(new TextEncoderStream())).text()
  expect(html.match(/<template data-sleek-swap=/g)).toHaveLength(2)
  expect(html).toMatch(/<\/script><script type="application\/json" data-sleek-hydrate>.*River.*<\/script>$/)
  expect(onOutcome.mock.calls).toEqual([['complete']])
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = html
  const mounted = await hydrateMount(app, { layer, container })
  try {
    for (const selector of [
      'title',
      'link[rel=canonical]',
      'meta[name=description]',
      ...['title', 'description', 'url', 'image'].map((key) => `meta[property="og:${key}"]`),
    ]) {
      const tags = document.head.querySelectorAll(selector)
      expect(tags).toHaveLength(1)
      expect(tags[0]!.outerHTML).toContain('River')
    }
  } finally {
    await mounted.dispose()
    container.remove()
  }
})

it.each(['cancel', 'interrupt', 'serialization'])('reports %s once instead of a successful end', async (kind) => {
  const onOutcome = vi.fn()
  const layer = Layer.succeed(Transfer, { dehydrate: () => ({ invalid: 1n }), hydrate: () => {} })
  const app = jsx(Pending, {
    stream: true,
    fallback: 'wait',
    children: kind === 'cancel' ? Effect.never : kind === 'interrupt' ? Effect.interrupt : 'ready',
  })
  const stream = await renderToStream(app, { layer: kind === 'serialization' ? layer : Layer.empty, onOutcome })
  if (kind === 'cancel') await stream.cancel()
  else {
    const body = new Response(stream.pipeThrough(new TextEncoderStream())).text()
    if (kind === 'serialization') await expect(body).rejects.toThrow()
    else await body
  }
  expect(onOutcome.mock.calls).toEqual([[kind === 'serialization' ? 'failed' : 'interrupted']])
})
