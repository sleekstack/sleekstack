import { swapIn } from './stream.js'
import { Cause, Data, Effect, type Layer, Option, type Scope } from 'effect'
import type { AtomStore } from '@sleekstack/core'
import { Transfer } from './transfer.js'
import {
  build,
  mount,
  collect,
  type Env,
  type Instance,
  flat,
  keysOf,
  type Leaf,
  type Live,
  type Mounted,
  wire,
  owned,
  start,
  watch,
} from './dom.js'
import type { Node } from './node.js'
import type { HydratingCell } from './pending.js'
import { Store } from './reactive.js'
import { checkAttr, checkTag, TEXT_SEPARATOR } from './string.js'

/** Finish swaps before the router selects which server tree to hydrate. */
export const applyStreamed = (container: Element): void => {
  container.querySelectorAll<HTMLTemplateElement>('template[data-sleek-swap]').forEach(swapIn)
}

/** `hydrateMount` on a container that a `mount` or `hydrateMount` already rendered into. */
export class HydrateConflict extends Data.TaggedError('HydrateConflict')<{ readonly container: Element }> {}

const SEPARATOR = TEXT_SEPARATOR.slice(4, -3)
const isSeparator = (d: ChildNode): boolean => d.nodeType === 8 && (d as Comment).data === SEPARATOR

/**
 * Server DOM that does not match the first client render (tag, text, instance host, or extra server nodes).
 * Reported through `onError` once per replaced subtree; the subtree is rebuilt so the DOM equals a client render.
 * Parser-normalised markup (an inserted `<tbody>`, an auto-closed `<p>`) is not supported and surfaces as a mismatch.
 */
export class HydrationMismatch extends Data.TaggedError('HydrationMismatch')<{
  readonly expected: string
  readonly found: string
}> {}

/** The `data-sleek-hydrate` state script is not valid JSON or not a v1 payload; hydration falls back to client initial values. */
export class HydratePayloadInvalid extends Data.TaggedError('HydratePayloadInvalid')<{ readonly reason: string }> {}

type Payload = { transfer?: unknown }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// Reads and removes the container's state script. Missing: nothing to seed. Malformed: reported and skipped.
const readPayload = (container: Element, onError?: (cause: Cause.Cause<unknown>) => void): Payload | undefined => {
  const scripts = [...container.children].filter((c) => c.matches('script[data-sleek-hydrate]'))
  let out: Payload | undefined
  for (const script of scripts) {
    script.remove()
    try {
      const p: unknown = JSON.parse(script.textContent ?? '')
      if (!isRecord(p) || p.v !== 1) throw new Error('not a v1 payload')
      out = { transfer: p.transfer }
    } catch (error) {
      sink(
        Cause.fail(new HydratePayloadInvalid({ reason: error instanceof Error ? error.message : String(error) })),
        onError,
      )
    }
  }
  return out
}

const sink = (cause: Cause.Cause<unknown>, onError?: (cause: Cause.Cause<unknown>) => void): void => {
  if (!onError) return console.error(cause)
  try {
    onError(cause)
  } catch (sinkError) {
    console.error(sinkError)
  }
}

// Seeds the layer's `Transfer` before the app's first run, so each component runs once with server state.
const seed = (p: Payload | undefined, onError?: (cause: Cause.Cause<unknown>) => void): Effect.Effect<void> =>
  Effect.map(Effect.serviceOption(Transfer), (transfer) => {
    if (!p) return
    if (Option.isSome(transfer) && p.transfer !== undefined)
      try {
        transfer.value.hydrate(p.transfer)
      } catch (error) {
        sink(
          Cause.fail(new HydratePayloadInvalid({ reason: error instanceof Error ? error.message : String(error) })),
          onError,
        )
      }
  })

const report = (env: Env, expected: string, found: ChildNode | string | undefined): void => {
  sink(
    Cause.fail(
      new HydrationMismatch({
        expected,
        found: typeof found === 'string' ? found : found ? found.nodeName : 'nothing',
      }),
    ),
    env.onError,
  )
}

const mismatch = (
  n: Leaf,
  key: string | undefined,
  dom: ChildNode | undefined,
  parent: globalThis.Node,
  env: Env,
  scopes: Array<Scope.Closeable>,
): Live | null => {
  report(env, n._tag === 'Element' ? `<${n.tag}>` : n._tag, dom)
  const l = build(n, key, env, scopes)
  if (l) parent.insertBefore(l.dom, dom ?? null)
  dom?.remove()
  return l
}

const textOf = (env: Env, n: Leaf): string =>
  n._tag === 'Text' ? n.text : n._tag === 'Bind' ? String(env.store.get(n.atom)) : ''

// One leaf against the DOM node at its position; null `dom` past the end. Creates DOM only on a mismatch or empty text.
const adoptOne = (
  n: Leaf,
  key: string | undefined,
  dom: ChildNode | undefined,
  parent: globalThis.Node,
  env: Env,
  scopes: Array<Scope.Closeable>,
): Live | null => {
  try {
    const keyed = key === undefined ? {} : { key }
    switch (n._tag) {
      case 'Text':
      case 'Bind': {
        const text = textOf(env, n)
        const d = dom
        // An empty string serializes to no node at all (the parser never makes an empty text node).
        if (text === '' && !(d?.nodeType === 3 && d.nodeValue === '')) {
          const t = env.doc.createTextNode('')
          parent.insertBefore(t, d ?? null)
          return { node: n, dom: t, kids: [] }
        }
        if (d?.nodeType !== 3 || d.nodeValue !== text) return mismatch(n, key, d, parent, env, scopes)
        return { node: n, dom: d, kids: [] }
      }
      case 'Element': {
        if (dom?.nodeType !== 1 || (dom as Element).localName !== checkTag(n.tag).toLowerCase())
          return mismatch(n, key, dom, parent, env, scopes)
        const el = dom as Element
        for (const [k, v] of Object.entries(n.attrs)) checkAttr(k, v)
        // Attributes and form `value` / `checked` are left as the server (or the user) left them.
        // A textarea's `value` is its server text content: no client child stands for it, so the text is left alone.
        const valued = n.tag === 'textarea' && n.children.length === 0
        const kids = valued ? [] : adoptAll(n.children, el, env, scopes)
        return { node: n, dom: el, kids, ...wire(el, n, env, true), ...keyed }
      }
      case 'Reactive': {
        if (dom?.nodeName !== 'SLEEK-REACTIVE') return mismatch(n, key, dom, parent, env, scopes)
        const host = dom as HTMLElement
        const inst: Instance = {
          lives: [],
          scopes: [],
          host,
          node: n,
          rerun: n.rerun,
          unsubs: [],
          fiber: undefined,
          queued: -1,
          epoch: 0,
          dead: false,
          scope: n.scope,
          frame: n.frame,
        }
        inst.lives = adoptAll([n.child], host, env, inst.scopes)
        collect(env.post, n)
        watch(inst, n, env)
        return { node: n, dom: host, kids: [], inst, ...keyed }
      }
    }
  } catch (error) {
    env.defect(error)
    return null
  }
}

const adoptAll = (
  nodes: ReadonlyArray<Node>,
  parent: globalThis.Node,
  env: Env,
  scopes: Array<Scope.Closeable>,
): Array<Live> => {
  for (const d of [...parent.childNodes]) if (isSeparator(d)) d.remove()
  const list = flat(nodes, scopes)
  const keys = keysOf(list, env)
  const lives: Array<Live> = []
  let dom = parent.firstChild ?? undefined
  for (let i = 0; i < list.length; i++) {
    const l = adoptOne(list[i]!, keys?.[i], dom, parent, env, scopes)
    if (!l) continue
    lives.push(l)
    dom = l.dom.nextSibling ?? undefined
  }
  // Extra server nodes go, reported once.
  if (dom) report(env, 'nothing', dom)
  while (dom) {
    const next = dom.nextSibling ?? undefined
    dom.remove()
    dom = next
  }
  return lives
}

/**
 * Hydrates server markup from `renderToString` in `container`: runs the app once and adopts the existing DOM
 * (listeners, `useLocal` slots and subscriptions attach; matching nodes are kept). Same options, `onError` and
 * dispose as `mount`; a later `mount` on the container replaces it. Rejects with `HydrateConflict` when the container
 * was already mounted or hydrated. The `data-sleek-hydrate` state script seeds the layer's `Transfer` before the
 * first run; a malformed one is reported as `HydratePayloadInvalid` and the
 * app starts from client initial values.
 */
export const hydrateMount = async <E, A, LE = never>(
  app: Effect.Effect<Node, E, A>,
  opts: {
    layer: Layer.Layer<Exclude<A, Store>, LE, never>
    container: Element
    onError?: (cause: Cause.Cause<unknown>) => void
    store?: AtomStore
  },
): Promise<Mounted> => {
  const { container, onError } = opts
  if (owned(container)) throw new HydrateConflict({ container })
  applyStreamed(container)
  const p = readPayload(container, onError)
  if (p) app = Effect.andThen(seed(p, onError), app) as typeof app
  let broken = false
  const cell: HydratingCell = { on: true }
  const h = await start(
    app,
    opts,
    (c, node, e, scopes) => adoptAll([node], c, { ...e, defect: (x) => ((broken = true), e.defect(x)) }, scopes),
    cell,
  )
  if (!broken) return h
  // A renderer defect mid-walk leaves the adopted tree untrustworthy: fall back to a full client render.
  await h.dispose()
  return mount(app, opts)
}
