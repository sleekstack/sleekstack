// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { Deferred, Effect, Layer } from 'effect'
// @ts-expect-error jsdom ships no types; the test needs a document that runs inline scripts
import { JSDOM } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'
import {
  applyStreamed,
  el,
  Head,
  hydrateMount,
  Pending,
  renderToStream,
  renderToString,
  streamScript,
  streamScriptHash,
  Transfer,
} from '../index'
import { jsx as rawJsx } from '../jsx-runtime'

const jsx = (type: any, props: any) => rawJsx(type, props)

/** Every chunk of `stream`, in order. */
const chunks = async (stream: ReadableStream<string>) => {
  const out: string[] = []
  for await (const c of stream as unknown as AsyncIterable<string>) out.push(c)
  return out
}

/** A page: a header, then a streamed boundary whose content waits on `gate`, with a nested one waiting on `inner`. */
const page = (gate: Deferred.Deferred<string>, inner: Deferred.Deferred<string>) =>
  jsx('main', {
    children: [
      jsx('h1', { children: 'shell' }),
      jsx(Pending, {
        stream: true,
        fallback: jsx('p', { children: 'loading' }),
        children: Effect.flatMap(Deferred.await(gate), (s) =>
          jsx('section', {
            children: [
              jsx('h2', { children: s }),
              jsx(Pending, {
                stream: true,
                fallback: jsx('i', { children: 'more' }),
                children: Effect.map(Deferred.await(inner), (t) => el('b', {}, t)),
              }),
            ],
          }),
        ),
      }),
    ],
  })

const paused = async (app: Effect.Effect<import('../node').Node>) => {
  let head = ''
  const reader = (await renderToStream(app, { layer: Layer.empty, onHead: (h) => (head = h) })).getReader()
  const shell = (await reader.read()).value!
  const dom = new JSDOM(`<head>${head}</head><body><main>${shell}</main></body>`, { runScripts: 'dangerously' })
  const doc: Document = dom.window.document
  const root = doc.querySelector('main')!
  const push = (chunk: string) => {
    root.insertAdjacentHTML('beforeend', chunk)
    const script = root.lastElementChild!
    expect(script.textContent).toBe(streamScript)
    script.replaceWith(Object.assign(doc.createElement('script'), { textContent: script.textContent }))
  }
  return { doc, root, reader, push }
}

const title = (children: string) => jsx(Head, { children: jsx('title', { children }) })

describe('renderToStream', () => {
  it('updates Head before hydration, only for the live pair in the originating render', async () => {
    const gate = Effect.runSync(Deferred.make<void>())
    const text = '</title><script>bad()</script> & "'
    const app = jsx(Pending, {
      stream: true,
      fallback: title('waiting'),
      children: Effect.andThen(Deferred.await(gate), title(text)),
    })
    const one = await paused(app)
    const two = await paused(app)
    expect(one.doc.title).toBe('waiting')
    await Effect.runPromise(Deferred.succeed(gate, undefined))
    const chunk = (await one.reader.read()).value!
    one.push(chunk)
    expect(one.doc.title).toBe(text)
    one.doc.title = 'new visit'
    one.push(chunk)
    two.push(chunk)
    expect([one.doc.title, two.doc.title]).toEqual(['new visit', 'waiting'])
    expect(one.root.querySelector('template,script')).toBeNull()
    expect(two.root.querySelector('template')).toBeNull()
    two.root.remove()
    two.doc.title = 'Current'
    two.root.insertAdjacentHTML('beforeend', (await two.reader.read()).value!)
    applyStreamed(two.root)
    expect(two.doc.title).toBe('Current')
  })
  it('publishes the inner title only after its parent, preserving unrelated document tags', async () => {
    const inner = jsx(Pending, { stream: true, fallback: title('inner wait'), children: title('inner ready') })
    const page = await paused(jsx(Pending, { stream: true, fallback: title('outer wait'), children: inner }))
    const other = page.doc.head.appendChild(page.doc.createElement('meta'))
    other.name = 'viewport'
    expect(page.doc.title).toBe('outer wait')
    page.push((await page.reader.read()).value!)
    expect(page.doc.title).toBe('inner wait')
    page.push((await page.reader.read()).value!)
    expect(page.doc.title).toBe('inner ready')
    expect(page.doc.head.querySelector('meta')).toBe(other)
  })

  it('sends the shell with the fallback first, then each boundary as it resolves, outer before inner', async () => {
    const [gate, inner] = await Effect.runPromise(Effect.all([Deferred.make<string>(), Deferred.make<string>()]))
    // The inner content resolves first: its chunk still waits for the outer one's.
    await Effect.runPromise(Deferred.succeed(inner, 'deep'))
    const stream = await renderToStream(page(gate, inner), { layer: Layer.empty })
    const reader = stream.getReader()
    const shell = (await reader.read()).value!
    const prefix = /sleek-p:([a-f0-9-]+:)/.exec(shell)![1]!
    expect(shell.replaceAll(prefix, '')).toBe(
      '<main><h1>shell</h1><!--sleek-p:1--><p>loading</p><!--/sleek-p:1--></main>',
    )
    await Effect.runPromise(Deferred.succeed(gate, 'feed'))
    const rest: string[] = []
    for (let r = await reader.read(); !r.done; r = await reader.read()) rest.push(r.value)
    expect(rest.map((part) => part.replaceAll(prefix, ''))).toEqual([
      `<template data-sleek-swap="1"><section><h2>feed</h2><!--sleek-p:2--><i>more</i><!--/sleek-p:2--></section></template><script>${streamScript}</script>`,
      `<template data-sleek-swap="2"><b>deep</b></template><script>${streamScript}</script>`,
    ])
  })

  it("the browser's script puts every boundary in place: the document is the string render's", async () => {
    const [gate, inner] = await Effect.runPromise(Effect.all([Deferred.make<string>(), Deferred.make<string>()]))
    await Effect.runPromise(Effect.all([Deferred.succeed(gate, 'feed'), Deferred.succeed(inner, 'deep')]))
    const streamed = (await chunks(await renderToStream(page(gate, inner), { layer: Layer.empty }))).join('')
    const dom = new JSDOM(`<body><div id="app">${streamed}</div></body>`, { runScripts: 'dangerously' })
    const whole = await renderToString(page(gate, inner), { layer: Layer.empty })
    expect(dom.window.document.getElementById('app')!.innerHTML).toBe(whole)
    expect(streamScriptHash).toBe(`'sha256-${createHash('sha256').update(streamScript).digest('base64')}'`)
  })

  it('hydrates a streamed page whose scripts never ran, and sends the payload after every boundary', async () => {
    const [gate, inner] = await Effect.runPromise(Effect.all([Deferred.make<string>(), Deferred.make<string>()]))
    await Effect.runPromise(Effect.all([Deferred.succeed(gate, 'feed'), Deferred.succeed(inner, 'deep')]))
    let state = 0
    const transfer = Layer.succeed(Transfer, {
      dehydrate: () => state,
      hydrate: (s: unknown) => void (state = s as number),
    } satisfies Transfer['Service'])
    const app = Effect.tap(page(gate, inner), () => Effect.sync(() => void (state = 7)))
    const streamed = (await chunks(await renderToStream(app, { layer: transfer }))).join('')
    expect(streamed).toMatch(
      /<\/template><script>.*<\/script><script type="application\/json" data-sleek-hydrate>\{"v":1,"transfer":7\}<\/script>$/,
    )
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = streamed
    const onError = vi.fn()
    const h = await hydrateMount(page(gate, inner), { layer: transfer, container, onError })
    expect(container.innerHTML).toBe(await renderToString(page(gate, inner), { layer: Layer.empty }))
    expect(onError).not.toHaveBeenCalled()
    await h.dispose()
  })

  it('a failed boundary keeps its fallback and is reported, or navigates when navigateOn says so', async () => {
    const fails = (tag: string) =>
      jsx('div', { children: jsx(Pending, { stream: true, fallback: 'wait', children: Effect.fail(tag) }) })
    const onError = vi.fn()
    expect(
      (await chunks(await renderToStream(fails('boom'), { layer: Layer.empty, onError })))
        .join('')
        .replaceAll(/[a-f0-9-]{36}:/g, ''),
    ).toBe('<div><!--sleek-p:1-->wait<!--/sleek-p:1--></div>')
    expect(onError).toHaveBeenCalledOnce()
    const to = `/login?next=%2Fa&label="<x>'"#done`
    const navigateOn = () => to
    const html = (await chunks(await renderToStream(fails('moved'), { layer: Layer.empty, navigateOn }))).join('')
    expect(html).toContain('data-sleek-to="/login?next=%2Fa&amp;label=&quot;&lt;x&gt;&#39;&quot;#done"')
    const container = document.createElement('div')
    container.innerHTML = html
    expect(container.querySelector('template')?.getAttribute('data-sleek-to')).toBe(to)
  })

  it('ends a missing render without the old layout, sibling work or article state', async () => {
    const gate = Effect.runSync(Deferred.make<void>())
    const stopped = vi.fn()
    const app = jsx('section', {
      children: [
        title('Article'),
        jsx(Pending, {
          stream: true,
          fallback: 'wait',
          children: Effect.andThen(Deferred.await(gate), Effect.fail('gone')),
        }),
        jsx(Pending, {
          stream: true,
          fallback: 'more',
          children: Effect.onInterrupt(Effect.never, () => Effect.sync(stopped)),
        }),
      ],
    })
    const layer = Layer.succeed(Transfer, { dehydrate: () => 'private', hydrate: () => {} })
    const stream = await renderToStream(app, { layer, missingOn: () => Effect.succeed(el('p', {}, 'missing')) })
    Effect.runSync(Deferred.succeed(gate, undefined))
    const reader = stream.getReader()
    await reader.read()
    const result = await reader.read()
    expect(result.value).toContain('missing')
    expect((await reader.read()).done).toBe(true)
    expect(stopped).toHaveBeenCalledOnce()
  })

  it('interrupts held content on cancellation without reporting a failure', async () => {
    const stopped = vi.fn()
    const onError = vi.fn()
    const app = jsx(Pending, {
      stream: true,
      fallback: 'wait',
      children: Effect.onInterrupt(Effect.never, () => Effect.sync(stopped)),
    })
    const stream = await renderToStream(app, { layer: Layer.empty, onError })
    await stream.cancel()
    expect(stopped).toHaveBeenCalledOnce()
    expect(onError).not.toHaveBeenCalled()
  })

  it('rejects like renderToString when the shell fails; a Pending without stream is awaited', async () => {
    await expect(renderToStream(Effect.fail('shell'), { layer: Layer.empty })).rejects.toBe('shell')
    const plain = jsx(Pending, { fallback: 'wait', children: Effect.succeed(el('b', {}, 'now')) })
    expect(await chunks(await renderToStream(plain, { layer: Layer.empty }))).toEqual(['<b>now</b>'])
  })
})
