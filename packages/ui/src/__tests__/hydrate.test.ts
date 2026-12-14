// @vitest-environment jsdom
import { Atom, makeAtomStore } from '@sleekstack/core'
import { Cause, Context, Effect, Layer } from 'effect'
import { act } from './helpers/act'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  el,
  Pending,
  Head,
  HydrateConflict,
  HydratePayloadInvalid,
  HydrationMismatch,
  hydrateMount,
  mount,
  type Mounted,
  renderToString,
  renderToStream,
  Transfer,
  useAtomValue,
  useEffect,
  useLocal,
  useRef,
} from '../index'
import { jsx as rawJsx } from '../jsx-runtime'

const jsx = (type: any, props: any) => rawJsx(type, props)
const tick = () => new Promise((r) => setTimeout(r, 0))

it.each([true, false])('adopts a completed streamed title once (inline: %s)', async (inline) => {
  const app = jsx(Pending, {
    stream: true,
    fallback: 'wait',
    children: jsx(Head, { children: jsx('title', { children: 'Ready' }) }),
  })
  const stream = await renderToStream(app, { layer: Layer.empty })
  const body = await new Response(stream.pipeThrough(new TextEncoderStream())).text()
  // @ts-expect-error jsdom has no bundled declarations
  const { JSDOM } = await import('jsdom')
  const doc: Document = new JSDOM(`<body><main>${body}</main></body>`, inline ? { runScripts: 'dangerously' } : {})
    .window.document
  const container = doc.querySelector('main')!
  const before = doc.head.querySelector('title')
  if (inline) expect(before?.textContent).toBe('Ready')
  else container.insertAdjacentHTML('beforeend', body.slice(body.indexOf('<template')))
  const h = await hydrateMount(app, { layer: Layer.empty, container })
  expect(doc.title).toBe('Ready')
  expect(doc.head.children).toHaveLength(1)
  if (inline) expect(doc.head.firstChild).toBe(before)
  await h.dispose()
  expect(doc.title).toBe('')
})

let handles: Array<Mounted> = []
afterEach(async () => {
  await act(async () => {
    for (const h of handles) await h.dispose()
  })
  handles = []
})

const all = (root: Element): Array<globalThis.Node> => {
  const out: Array<globalThis.Node> = []
  const walk = (n: globalThis.Node) => n.childNodes.forEach((c) => (out.push(c), walk(c)))
  walk(root)
  return out
}

// Server-renders `app`, parses it into a container, and hydrates the same app there.
const serverThenHydrate = async (app: () => any) => {
  const container = document.createElement('div')
  container.innerHTML = await renderToString(app(), { layer: Layer.empty })
  const before = all(container).filter((n) => !(n.nodeType === 8))
  const onError = vi.fn()
  let h!: Mounted
  await act(async () => void (h = await hydrateMount(app(), { layer: Layer.empty, container, onError })))
  handles.push(h)
  expect(onError).not.toHaveBeenCalled()
  return { container, before }
}

describe('hydrateMount', () => {
  it('an effectful component hydrates the server markup, then runs its effect with its ref set', async () => {
    const seen: Array<string | undefined> = []
    const C = () =>
      Effect.flatMap(useRef<HTMLElement>(), (ref) =>
        Effect.andThen(
          useEffect(() => void seen.push(ref.current?.tagName), []),
          jsx('button', { ref, children: 'go' }),
        ),
      )
    const { container, before } = await serverThenHydrate(() => jsx(C, {}))
    expect(all(container)).toEqual(before)
    expect(container.querySelector('sleek-reactive')).not.toBeNull()
    expect(seen).toEqual(['BUTTON'])
  })

  it('keeps every server DOM node, runs each component once, and wires onClick + useLocal at once', async () => {
    const runs = { counter: 0, label: 0 }
    const flag = Atom.make('x')
    const Label = () => (runs.label++, Effect.flatMap(useAtomValue(flag), (f) => jsx('i', { children: ['a', f, 'b'] })))
    const Counter = () =>
      Effect.flatMap(
        Effect.sync(() => runs.counter++),
        () =>
          Effect.flatMap(useLocal(0), ([n, set]) => jsx('button', { onClick: () => set(n + 1), children: `n=${n}` })),
      )
    const App = () => jsx('div', { class: 'app', children: [jsx(Label, {}), jsx(Counter, {})] })

    const { container, before } = await serverThenHydrate(() => jsx(App, {}))
    // Server rendered each component once; hydration once more.
    expect(runs).toEqual({ counter: 2, label: 2 })
    expect(all(container)).toEqual(before)
    expect(container.querySelector('i')!.childNodes).toHaveLength(3)

    const button = container.querySelector('button')!
    await act(async () => button.click())
    await act(tick)
    expect(button.textContent).toBe('n=1')
    expect(container.querySelector('button')).toBe(button)
    expect(runs.label).toBe(2)
  })

  it('a second hydrateMount on one container rejects with HydrateConflict without running the app', async () => {
    let runs = 0
    const App = () => (runs++, jsx('p', { children: 'hi' }))
    const { container } = await serverThenHydrate(() => jsx(App, {}))
    runs = 0
    await expect(hydrateMount(jsx(App, {}), { layer: Layer.empty, container })).rejects.toBeInstanceOf(HydrateConflict)
    expect(runs).toBe(0)
    expect(container.innerHTML).toBe('<p>hi</p>')
  })

  it('mount then hydrateMount rejects with HydrateConflict; hydrateMount then mount replaces the content', async () => {
    const container = document.createElement('div')
    let m!: Mounted
    await act(async () => void (m = await mount(jsx('p', { children: 'a' }), { layer: Layer.empty, container })))
    handles.push(m)
    await expect(hydrateMount(jsx('p', { children: 'a' }), { layer: Layer.empty, container })).rejects.toMatchObject({
      _tag: 'HydrateConflict',
    })

    const { container: c2 } = await serverThenHydrate(() => jsx('p', { children: 'a' }))
    await act(
      async () => void handles.push(await mount(jsx('b', { children: 'z' }), { layer: Layer.empty, container: c2 })),
    )
    expect(c2.innerHTML).toBe('<b>z</b>')
  })
})

class Greeting extends Context.Service<Greeting, string>()('Greeting') {}

// Hydrates `server` markup (optionally mutated) with `client`; returns the mismatches reported and a fresh client render.
const mismatchCase = async (opts: {
  server: () => any
  client: () => any
  serverLayer?: Layer.Layer<any>
  clientLayer?: Layer.Layer<any>
  html?: (h: string) => string
  mutate?: (c: Element) => void
}) => {
  const container = document.createElement('div')
  const html = await renderToString(opts.server(), { layer: opts.serverLayer ?? Layer.empty })
  container.innerHTML = opts.html ? opts.html(html) : html
  opts.mutate?.(container)
  const onError = vi.fn()
  await act(
    async () =>
      void handles.push(
        await hydrateMount(opts.client(), { layer: (opts.clientLayer ?? Layer.empty) as any, container, onError }),
      ),
  )
  const fresh = document.createElement('div')
  await act(
    async () =>
      void handles.push(
        await mount(opts.client(), {
          layer: (opts.clientLayer ?? Layer.empty) as any,
          container: fresh,
          onError: () => {},
        }),
      ),
  )
  const errors = onError.mock.calls.map(([c]) => Cause.squash(c))
  return { container, fresh, errors, mismatches: errors.filter((e) => e instanceof HydrationMismatch) }
}

describe('hydrateMount mismatch', () => {
  it('a non-deterministic render reports one HydrationMismatch and the DOM equals a client render', async () => {
    let n = 0
    const app = () => jsx('div', { children: [jsx('b', { children: 'same' }), jsx('i', { children: `t${n++}` })] })
    const { container, fresh, mismatches } = await mismatchCase({ server: app, client: app })
    expect(mismatches).toHaveLength(1)
    expect(mismatches[0]).toMatchObject({ _tag: 'HydrationMismatch', expected: 'Text', found: '#text' })
    expect(container.innerHTML).toBe(fresh.innerHTML.replace('t2', 't1'))
  })

  it('a differing client Layer is a mismatch only when the output differs', async () => {
    const App = () => Effect.map(Greeting, (g) => el('p', {}, g))
    const same = await mismatchCase({
      server: () => jsx(App, {}),
      client: () => jsx(App, {}),
      serverLayer: Layer.succeed(Greeting, 'hi'),
      clientLayer: Layer.succeed(Greeting, 'hi'),
    })
    expect(same.errors).toEqual([])
    const differ = await mismatchCase({
      server: () => jsx(App, {}),
      client: () => jsx(App, {}),
      serverLayer: Layer.succeed(Greeting, 'hi'),
      clientLayer: Layer.succeed(Greeting, 'bye'),
    })
    expect(differ.mismatches).toHaveLength(1)
    expect(differ.container.innerHTML).toBe(differ.fresh.innerHTML)
  })

  it('browser-mutated DOM: a replaced node and an injected extra node each report once', async () => {
    const app = () => jsx('ul', { children: [jsx('li', { children: 'a' }), jsx('li', { children: 'b' })] })
    const { container, fresh, mismatches } = await mismatchCase({
      server: app,
      client: app,
      mutate: (c) => {
        c.querySelector('li')!.replaceWith(document.createElement('span'))
        c.querySelector('ul')!.append(document.createElement('ins'), document.createElement('ins'))
      },
    })
    expect(mismatches.map((m) => [m.expected, m.found])).toEqual([
      ['<li>', 'SPAN'],
      ['nothing', 'INS'],
    ])
    expect(container.innerHTML).toBe(fresh.innerHTML)
  })

  // Documented non-goal: the parser inserts <tbody>, so the walk sees a mismatch and recovers.
  it('parser-normalised DOM is not adopted: it reports and recovers to a client render', async () => {
    const app = () => jsx('table', { children: jsx('tr', { children: jsx('td', { children: 'c' }) }) })
    const { container, fresh, mismatches } = await mismatchCase({ server: app, client: app })
    expect(mismatches.length).toBeGreaterThan(0)
    expect(container.innerHTML).toBe(fresh.innerHTML)
  })

  it('a renderer defect during the walk falls back to a full client render of the container', async () => {
    const container = document.createElement('div')
    container.innerHTML = await renderToString(
      jsx('div', { children: [jsx('b', { children: 'ok' }), jsx('i', { children: 'x' })] }),
      { layer: Layer.empty },
    )
    const server = [...container.querySelectorAll('b')]
    const onError = vi.fn()
    // An invalid attribute name makes `checkAttr` throw while adopting the client tree.
    const client = () => Effect.succeed(el('div', {}, el('b', {}, 'ok'), el('i', { 'bad name': 'v' }, 'x')))
    await act(async () => void handles.push(await hydrateMount(client(), { layer: Layer.empty, container, onError })))
    expect(onError).toHaveBeenCalled()
    expect(container.querySelector('b')).not.toBe(server[0])
    const fresh = document.createElement('div')
    await act(
      async () => void handles.push(await mount(client(), { layer: Layer.empty, container: fresh, onError: () => {} })),
    )
    expect(container.innerHTML).toBe(fresh.innerHTML)
  })
})

describe('hydrateMount keyed lists, form values, whitespace', () => {
  const keyed = (tag: string, key: string, ...children: Array<any>): any => ({
    ...(el(tag, {}, ...children) as any),
    key,
  })

  it('keyed elements and keyed components keep server node identity, and a later reorder moves them', async () => {
    const order = Atom.make(['a', 'b', 'c'])
    const Item = (p: { id: string }) => Effect.succeed(el('b', {}, p.id))
    const App = () =>
      Effect.flatMap(useAtomValue(order), (ks) =>
        jsx('div', {
          children: [
            Effect.succeed(el('ul', {}, ...ks.map((k) => keyed('li', k, k)))),
            ...ks.map((k) => jsx(Item, { id: k, key: k })),
          ],
        }),
      )
    const container = document.createElement('div')
    container.innerHTML = await renderToString(jsx(App, {}), { layer: Layer.empty })
    const before = all(container).filter((n) => n.nodeType !== 8)
    const lis = [...container.querySelectorAll('li')]
    const items = [...container.querySelectorAll('b')]
    const store = makeAtomStore()
    const onError = vi.fn()
    await act(
      async () =>
        void handles.push(await hydrateMount(jsx(App, {}), { layer: Layer.empty, container, onError, store })),
    )
    expect(onError).not.toHaveBeenCalled()
    expect(all(container)).toEqual(before)

    await act(async () => store.set(order, ['c', 'a', 'b']))
    await act(tick)
    expect([...container.querySelectorAll('li')]).toEqual([lis[2], lis[0], lis[1]])
    expect([...container.querySelectorAll('b')]).toEqual([items[2], items[0], items[1]])
  })

  it('a duplicate key reports DuplicateKey as in mount and the walk still adopts', async () => {
    const app = () => Effect.succeed(el('ul', {}, keyed('li', 'd', '1'), keyed('li', 'd', '2')))
    const container = document.createElement('div')
    container.innerHTML = await renderToString(app(), { layer: Layer.empty })
    const before = all(container)
    const onError = vi.fn()
    await act(async () => void handles.push(await hydrateMount(app(), { layer: Layer.empty, container, onError })))
    expect(onError.mock.calls.map(([c]) => Cause.squash(c))).toEqual([
      expect.objectContaining({ _tag: 'DuplicateKey', key: 'd' }),
    ])
    expect(all(container)).toEqual(before)
  })

  it('a value typed into an input before hydrate, and its focus, survive', async () => {
    const app = () => Effect.succeed(el('form', {}, el('input', { value: 'server' }), el('textarea', {})))
    const container = document.createElement('div')
    document.body.append(container)
    container.innerHTML = await renderToString(app(), { layer: Layer.empty })
    const input = container.querySelector('input')!
    input.value = 'typed'
    input.focus()
    const onError = vi.fn()
    await act(async () => void handles.push(await hydrateMount(app(), { layer: Layer.empty, container, onError })))
    expect(onError).not.toHaveBeenCalled()
    expect(container.querySelector('input')).toBe(input)
    expect(input.value).toBe('typed')
    expect(document.activeElement).toBe(input)
    container.remove()
  })

  it.each(['', '\n', '\nx', '\r\nx', '\rx', 'a\n'])(
    'a textarea value %j round-trips through the HTML parser',
    async (value) => {
      const container = document.createElement('div')
      container.innerHTML = await renderToString(Effect.succeed(el('textarea', { value })), { layer: Layer.empty })
      const typed = document.createElement('textarea')
      typed.value = value
      expect(container.querySelector('textarea')!.value).toBe(typed.value)
    },
  )

  it('a textarea value adopts its server text: no mismatch, no node removed, typed text kept, atom changes apply', async () => {
    const bio = Atom.make('\nserver bio')
    const App = () =>
      jsx('form', { children: [jsx('textarea', { value: 'static' }), jsx('textarea', { name: 'b', value: bio })] })
    const container = document.createElement('div')
    container.innerHTML = await renderToString(jsx(App, {}), { layer: Layer.empty })
    const before = all(container)
    const [plain, bound] = [...container.querySelectorAll('textarea')]
    expect([plain!.value, bound!.value]).toEqual(['static', '\nserver bio'])
    plain!.value = 'typed'
    const store = makeAtomStore()
    const onError = vi.fn()
    await act(
      async () =>
        void handles.push(await hydrateMount(jsx(App, {}), { layer: Layer.empty, container, onError, store })),
    )
    expect(onError).not.toHaveBeenCalled()
    expect(all(container)).toEqual(before)
    expect([plain!.value, bound!.value]).toEqual(['typed', '\nserver bio'])
    await act(async () => store.set(bio, 'next'))
    expect(bound!.value).toBe('next')
  })

  it('adjacent text, whitespace-only text and empty text adopt without creating nodes', async () => {
    const name = Atom.make('')
    const App = () => Effect.flatMap(useAtomValue(name), (n) => jsx('p', { children: ['  ', 'a', ' ', n, 'b', '\n'] }))
    const { container, before } = await serverThenHydrate(() => jsx(App, {}))
    const p = container.querySelector('p')!
    expect(p.textContent).toBe('  a b\n')
    // The empty text is the only node created (it serializes to nothing).
    expect(all(container).filter((n) => !before.includes(n))).toHaveLength(1)
    expect([...p.childNodes].every((n) => n.nodeType === 3)).toBe(true)
  })
})

describe('hydrateMount Pending (R2)', () => {
  it('a server-rendered Pending adopts its content with no fallback and no mismatch; later re-runs fork as usual', async () => {
    // v0 resolves on its own (server render and hydration); later values wait for the test to release them, so
    // the "old content stays" check cannot race a timer on a slow runner.
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const Slow = (p: { v: number }) =>
      Effect.andThen(
        p.v === 0 ? Effect.sleep('5 millis') : Effect.promise(() => gate),
        jsx('b', { children: `v${p.v}` }),
      )
    const App = () =>
      Effect.flatMap(useLocal(0), ([v, set]) =>
        jsx('div', {
          children: [
            jsx('button', { onClick: () => set(v + 1), children: '+' }),
            jsx(Pending, { fallback: jsx('i', { children: 'wait' }), children: jsx(Slow, { v }) }),
          ],
        }),
      )
    const { container, before } = await serverThenHydrate(() => jsx(App, {}))
    expect(container.querySelector('i')).toBeNull()
    expect(all(container)).toEqual(before)
    expect(container.querySelector('b')!.textContent).toBe('v0')
    // After hydration a parent re-run forks again: the old content stays (no fallback) until the new one resolves.
    await act(async () => container.querySelector('button')!.click())
    expect(container.querySelector('b')!.textContent).toBe('v0')
    expect(container.querySelector('i')).toBeNull()
    await act(async () => (release(), await new Promise((r) => setTimeout(r, 30))))
    expect(container.querySelector('b')!.textContent).toBe('v1')
    expect(container.querySelector('i')).toBeNull()
  })
})

describe('hydrateMount state payload (R5)', () => {
  const count = Atom.make(0)
  const Show = () => Effect.flatMap(useAtomValue(count), (n) => jsx('b', { children: `n=${n}` }))

  it.each([
    ['missing', '', 0],
    ['malformed JSON', '<script type="application/json" data-sleek-hydrate>{nope</script>', 1],
    ['wrong shape', '<script type="application/json" data-sleek-hydrate>{"v":2}</script>', 1],
  ])('%s payload falls back to client initial values', async (_, script, reports) => {
    const container = document.createElement('div')
    container.innerHTML = '<sleek-reactive style="display: contents;"><b>n=7</b></sleek-reactive>' + script
    const onError = vi.fn()
    await act(
      async () => void handles.push(await hydrateMount(jsx(Show, {}), { layer: Layer.empty, container, onError })),
    )
    const tags = onError.mock.calls.map(([c]) => (Cause.findErrorOption(c) as any).value?._tag)
    expect(tags.filter((t) => t === 'HydratePayloadInvalid')).toHaveLength(reports)
    expect(container.querySelector('b')!.textContent).toBe('n=0')
    expect(container.querySelector('script')).toBeNull()
  })
})

describe('hydrateMount Transfer', () => {
  // A stand-in for outside state (a query cache): what the server `dehydrate`s, the client `hydrate`s.
  const transfer = (state: { value: string }) => ({
    dehydrate: () => ({ value: state.value }),
    hydrate: (s: unknown) => {
      if (typeof (s as { value?: unknown })?.value !== 'string') throw new Error('not a transfer state')
      state.value = (s as { value: string }).value
    },
  })
  const Read = (state: { value: string }) => () => jsx('b', { children: state.value })

  it("the server's Transfer state seeds the client's before the first run", async () => {
    const server = { value: 'srv' }
    const container = document.createElement('div')
    container.innerHTML = await renderToString(jsx(Read(server), {}), {
      layer: Layer.succeed(Transfer, transfer(server)),
    })
    expect(container.querySelector('script[data-sleek-hydrate]')!.textContent).toContain('"transfer":{"value":"srv"}')
    const client = { value: 'client' }
    const onError = vi.fn()
    await act(
      async () =>
        void handles.push(
          await hydrateMount(jsx(Read(client), {}), {
            layer: Layer.succeed(Transfer, transfer(client)),
            container,
            onError,
          }),
        ),
    )
    expect(onError).not.toHaveBeenCalled()
    expect(container.querySelector('b')!.textContent).toBe('srv')
  })

  it('a state its Transfer rejects is reported as HydratePayloadInvalid', async () => {
    const container = document.createElement('div')
    const client = { value: 'client' }
    container.innerHTML =
      (await renderToString(jsx(Read(client), {}), { layer: Layer.empty })) +
      '<script type="application/json" data-sleek-hydrate>{"v":1,"atoms":{},"transfer":{"value":1}}</script>'
    const errors: Array<Cause.Cause<unknown>> = []
    await act(
      async () =>
        void handles.push(
          await hydrateMount(jsx(Read(client), {}), {
            layer: Layer.succeed(Transfer, transfer(client)),
            container,
            onError: (c) => void errors.push(c),
          }),
        ),
    )
    expect(errors.map((c) => Cause.squash(c))).toEqual([expect.any(HydratePayloadInvalid)])
    expect(client.value).toBe('client')
  })

  it('an atom-valued attribute follows its atom after hydration, without rewriting the server value', async () => {
    const tone = Atom.make('a')
    const App = () => jsx('p', { 'data-tone': tone, children: 'x' })
    const container = document.createElement('div')
    container.innerHTML = await renderToString(jsx(App, {}), { layer: Layer.empty })
    const p = container.querySelector('p')!
    p.setAttribute('data-tone', 'edited')
    const store = makeAtomStore()
    await act(async () => void handles.push(await hydrateMount(jsx(App, {}), { layer: Layer.empty, container, store })))
    expect(p.getAttribute('data-tone')).toBe('edited')
    await act(async () => store.set(tone, 'b'))
    expect(p.getAttribute('data-tone')).toBe('b')
  })
})

describe('hydrateMount Head (R4)', () => {
  it('adopts the server head tags without copies; they leave with their Head; a server tag no Head renders stays', async () => {
    const show = Atom.make(true)
    const Tags = () =>
      jsx(Head, {
        children: [
          jsx('meta', { charset: 'utf-8' }),
          jsx('title', { children: 'Page' }),
          jsx('meta', { name: 'description', content: 'page' }),
          jsx('link', { rel: 'icon', href: '/i.svg' }),
        ],
      })
    const App = () => Effect.flatMap(useAtomValue(show), (on) => jsx('main', { children: on ? jsx(Tags, {}) : 'off' }))
    const container = document.body.appendChild(document.createElement('div'))
    let head = ''
    container.innerHTML = await renderToString(jsx(App, {}), { layer: Layer.empty, onHead: (h) => (head = h) })
    // `robots` is a server tag the client never renders: left as it is.
    document.head.innerHTML = head + '<meta name="robots" content="none">'
    const server = [...document.head.children]
    const store = makeAtomStore()
    const onError = vi.fn()
    await act(
      async () =>
        void handles.push(await hydrateMount(jsx(App, {}), { layer: Layer.empty, container, store, onError })),
    )
    expect(onError).not.toHaveBeenCalled()
    expect(document.head.children).toHaveLength(server.length)
    expect(server.every((el, i) => document.head.children[i] === el)).toBe(true)
    // Adopted tags are the Head's own: removed with it, not restored to the server copy.
    await act(async () => store.set(show, false))
    expect(document.head.innerHTML).toBe('<meta name="robots" content="none">')
    document.head.replaceChildren()
    container.remove()
  })
})
