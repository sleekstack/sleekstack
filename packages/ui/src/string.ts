import { type Cause, Effect, type Layer, Option } from 'effect'
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { reportRenderError, type RunOptions, runToNode } from './component.js'
import type { HeadTag } from './head.js'
import type { ElementNode, Node } from './node.js'
import { Frame, makeFrame, Store } from './reactive.js'
import { type RenderRegistry, streamedOf } from './streaming.js'
import { Transfer } from './transfer.js'

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!)

const TAG = /^[a-zA-Z][a-zA-Z0-9-]*$/
const ATTR = /^[^\s"'<>\/=\x00-\x1f]+$/
/** Renderer-written host tags; user-built elements may not use them. */
const RESERVED_TAGS = new Set(['sleek-reactive'])
/** Separates adjacent text nodes so HTML parsing keeps them apart (hydration maps one `Text` to one DOM text node). */
export const TEXT_SEPARATOR = '<!--sleek-t-->'
/** Rejects invalid tag names and the renderer-written `sleek-reactive` host. */
export const checkTag = (name: string): string => checkName(TAG, 'tag', name)
const checkName = (re: RegExp, kind: string, name: string): string => {
  if (!re.test(name) || (kind === 'tag' && RESERVED_TAGS.has(name.toLowerCase())))
    throw new TypeError(`Invalid ${kind} name: ${JSON.stringify(name)}`)
  return name
}

/** HTML void elements: written without a closing tag, and without children. */
const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i

const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href'])
/** Shared attribute policy: rejects invalid names, inline handlers, renderer-owned `data-sleek-*`, `srcdoc` and `javascript:` URLs. */
export const checkAttr = (name: string, value: string): void => {
  checkName(ATTR, 'attribute', name)
  const lower = name.toLowerCase()
  const unsafeUrl = URL_ATTRS.has(lower) && /^javascript:/i.test(value.replace(/[\s\x00-\x1f]/g, ''))
  if (lower.startsWith('on') || lower.startsWith('data-sleek-') || lower === 'srcdoc' || unsafeUrl)
    throw new TypeError(`Unsafe attribute: ${JSON.stringify(name)}`)
}

// Per-render state.
export interface Collector {
  store: AtomStore
  onError?: (cause: Cause.Cause<unknown>) => void
  /** What the serialized `Head`s emitted, in document order; unset, they are checked and dropped. */
  head?: Array<HeadMark>
  registry?: RenderRegistry
}

const JSON_ESCAPES = /[<>&\u2028\u2029]/g
/** JSON safe inside a `<script>`: `<`, `>`, `&`, U+2028 and U+2029 become `\uXXXX`. */
export const scriptJson = (value: unknown): string =>
  JSON.stringify(value).replace(JSON_ESCAPES, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

/** Hydration state (`data-sleek-hydrate`): the layer's `Transfer` state, omitted when there is none. */
export const payload = (transfer: unknown): string =>
  transfer === undefined
    ? ''
    : `<script type="application/json" data-sleek-hydrate>${scriptJson({ v: 1, transfer })}</script>`

// Atom-valued attributes render their current value; they are not resumed.
const boundAttrs = (node: ElementNode, c: Collector): string =>
  Object.entries(node.bound ?? {})
    .map(([k, a]) => {
      const v = c.store.get(a)
      return v == null || v === false ? '' : (checkAttr(k, String(v)), ` ${k}="${v === true ? '' : escape(String(v))}"`)
    })
    .join('')

// A browser ignores a textarea's `value` attribute: its value is written as the (escaped, RCDATA) content instead.
// The parser drops one newline right after `<textarea>`, so a value starting with one gets an extra newline.
const textareaValue = (node: ElementNode, c: Collector): string | undefined => {
  const bound = node.bound?.value
  if (!bound && !Object.hasOwn(node.attrs, 'value')) return undefined
  if (node.children.length > 0) throw new TypeError('A <textarea> with a value cannot have children')
  const v: unknown = bound ? c.store.get(bound) : node.attrs.value
  const s = v == null || v === false || v === true ? '' : String(v)
  return (/^[\r\n]/.test(s) ? '\n' : '') + escape(s)
}
const withoutValue = (node: ElementNode): ElementNode => {
  const { value: _a, ...attrs } = node.attrs
  const { value: _b, ...bound } = node.bound ?? {}
  return { ...node, attrs, bound }
}

// Same host markup the DOM renderer creates (`dom.ts` build), so server DOM maps one-to-one onto the client tree.
const HOST_OPEN = (tag: string): string => `<${tag} style="display: contents;">`

// An atom binding renders as bare text, so it needs a separator next to other text like a Text node does.
const isText = (n: Node | undefined): boolean => n?._tag === 'Text' || n?._tag === 'Bind'

/** One `Head` run: its instance depth, its valid tags, and the errors of the ones it rejected. */
export interface HeadMark {
  readonly depth: number
  readonly tags: ReadonlyArray<HeadTag>
  readonly errors: ReadonlyArray<unknown>
}
/** What a `Head` emitted, keyed by its output node; `renderToString` collects it as it serializes the node. */
export const headOf = new WeakMap<Node, HeadMark>()
// An invalid head tag rejects the render, like an invalid element, and is reported to `onError` (the render already ran).
const collectHead = (n: Node, c: Collector): void => {
  const mark = headOf.get(n)
  if (!mark) return
  if (mark.errors.length > 0) {
    if (c.onError) reportRenderError(mark.errors[0], c.onError)
    throw mark.errors[0]
  }
  c.head?.push(mark)
}

/** The DOM's dedupe: per key the deepest tag, the last on a tie, at the key's first place; an unkeyed tag is its own key. */
export const headWinners = (marks: ReadonlyArray<HeadMark>): Map<string | HeadTag, HeadTag> => {
  const win = new Map<string | HeadTag, { readonly depth: number; readonly tag: HeadTag }>()
  for (const { depth, tags } of marks)
    for (const tag of tags) {
      const key = tag.key ?? tag
      if (depth >= (win.get(key)?.depth ?? -1)) win.set(key, { depth, tag })
    }
  return new Map([...win].map(([k, { tag }]) => [k, tag]))
}

/** Head markup of the winning tags. */
export const headHtml = (marks: ReadonlyArray<HeadMark>): string =>
  [...headWinners(marks).values()].map(tagHtml).join('')

export function tagHtml(t: HeadTag) {
  const attrs = Object.entries(t.attrs)
    .map(([k, v]) => ` ${k}="${escape(v)}"`)
    .join('')
  return `<${t.tag}${attrs}>${t.tag === 'title' ? `${escape(t.text)}</title>` : ''}`
}

// A streamed boundary's fallback sits between `<!--sleek-p:id-->` and `<!--/sleek-p:id-->`, which the swap replaces.
const markers = new WeakMap<Node, string>()
const marker = (html: string, mark?: HeadMark): Node => {
  const n: Node = { _tag: 'Fragment', children: [] }
  markers.set(n, html)
  if (mark) headOf.set(n, mark)
  return n
}
const flatten = (nodes: ReadonlyArray<Node>, c: Collector): Array<Node> =>
  nodes.flatMap((n) => {
    if (n._tag !== 'Fragment' || markers.has(n)) return [n]
    if (headOf.has(n)) return [marker('', headOf.get(n))]
    const id = streamedOf.get(n)
    const inner = flatten(n.children, c)
    if (id === undefined || !c.registry) return inner
    const b = c.registry.get(id)!
    const key = `${c.registry.identity}:${id}`
    return [marker(`<!--sleek-p:${key}-->`, b.start), ...inner, marker(`<!--/sleek-p:${key}-->`, b.end)]
  })
/** Children markup. */
export const serializeAll = (nodes: ReadonlyArray<Node>, c: Collector): string => {
  let previous: Node | undefined
  return flatten(nodes, c)
    .map((n) => {
      collectHead(n, c)
      const html = markers.get(n)
      if (html === '') return ''
      const separator = isText(n) && isText(previous) ? TEXT_SEPARATOR : ''
      previous = n
      return html ?? separator + serialize(n, c)
    })
    .join('')
}

const serialize = (node: Node, c: Collector): string => {
  switch (node._tag) {
    case 'Text':
      return escape(node.text)
    case 'Bind':
      return escape(String(c.store.get(node.atom)))
    case 'Fragment':
      return serializeAll([node], c)
    case 'Element': {
      checkTag(node.tag)
      const text = node.tag === 'textarea' ? textareaValue(node, c) : undefined
      const shown = text === undefined ? node : withoutValue(node)
      const attrs =
        Object.entries(shown.attrs)
          .map(([k, v]) => (checkAttr(k, v), ` ${k}="${escape(v)}"`))
          .join('') + boundAttrs(shown, c)
      const inner = text ?? serializeAll(node.children, c)
      if (!VOID.test(node.tag)) return `<${node.tag}${attrs}>${inner}</${node.tag}>`
      if (inner !== '') throw new TypeError(`Void element <${node.tag}> cannot have children`)
      return `<${node.tag}${attrs}>`
    }
    case 'Reactive':
      return `${HOST_OPEN('sleek-reactive')}${serialize(node.child, c)}</sleek-reactive>`
  }
}

/**
 * String renderer (SSR and tests). Rejection contract matches `mount`. Provides a fresh `Store`, disposed afterwards.
 * The layer's `Transfer` state goes into a trailing `data-sleek-hydrate` script that `hydrateMount` seeds from. `onHead` receives the `Head` tags'
 * markup for the document head (deduped like the DOM: the deepest `Head` wins); an invalid head tag rejects like an element.
 */
export const renderToString = async <E, A, LE = never>(
  app: Effect.Effect<Node, E, A>,
  opts: { layer: Layer.Layer<Exclude<A, Store>, LE, never>; onHead?: (html: string) => void } & RunOptions,
): Promise<string> => {
  // Idle nodes stay until dispose, so atoms the render read outlive it.
  const store = makeAtomStore({ scheduleTask: () => {} })
  try {
    let transfer: unknown
    // The layer's `Transfer` (when it provides one) is read after the render's fetches settled.
    const captured = Effect.tap(app, () =>
      Effect.map(
        Effect.serviceOption(Transfer),
        (t) => void (transfer = Option.isSome(t) ? t.value.dehydrate() : undefined),
      ),
    )
    const withStore = captured.pipe(
      Effect.provideService(Store, store),
      Effect.provideService(Frame, makeFrame()),
    ) as Effect.Effect<Node, E, Exclude<A, Store>>
    const node = await runToNode(withStore, opts.layer, opts)
    const head: Array<HeadMark> = []
    const c: Collector = {
      store,
      onError: opts.onError,
      head,
    }
    const html = serialize(node, c)
    opts.onHead?.(headHtml(head))
    return html + payload(transfer)
  } finally {
    await store.dispose()
  }
}
