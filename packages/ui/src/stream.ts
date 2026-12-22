import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { Cause, Context, Effect, Exit, Fiber, type Layer, Option } from 'effect'
import { nodeOrThrow, type RunOptions } from './component.js'
import type { Node } from './node.js'
import { keyAttrs } from './head.js'
import { Frame, makeFrame, Store } from './reactive.js'
import {
  type Collector,
  escape,
  type HeadMark,
  headHtml,
  headWinners,
  payload,
  serializeAll,
  tagHtml,
} from './string.js'
import { RenderRegistry, Streaming } from './streaming.js'
import { Transfer } from './transfer.js'

/** Fixed bytes, independent of bundler transformations. Keep in sync with swapIn. */
export const streamScript = [
  '(function(s){var t=s.previousElementSibling,r=t.parentNode,d=t.dataset,i=d.sleekSwap,h=document.head;',
  's.remove();t.remove();if(!r.isConnected)return;var w=document.createTreeWalker(r,128),a,b;',
  'while((a=w.nextNode())&&a.data!=="sleek-p:"+i);if(!a)return;',
  'for(b=a.nextSibling;b&&!(b.nodeType===8&&b.data==="/sleek-p:"+i);b=b.nextSibling);if(!b)return;',
  'if(d.sleekTo)return location.replace(d.sleekTo);',
  'for(var p of t.content.querySelectorAll("template[data-sleek-head]")){',
  'var e=p.content.firstElementChild,k=JSON.parse(p.dataset.sleekHead),',
  'o=Array.from(h.children).find(x=>k?x.localName===e.localName&&Object.keys(k).every(n=>x.getAttribute(n)===k[n]):x.isEqualNode(e));',
  'if(p.hasAttribute("data-sleek-drop")){if(o)o.remove()}else if(o&&k)o.replaceWith(e);else h.append(e);p.remove()}',
  'if(d.sleekTerminal!==undefined){var m=r.querySelector(":scope > template[data-sleek-rewrite]");r.replaceChildren(t.content);if(m)r.prepend(m);return}',
  'while(a.nextSibling!==b)a.nextSibling.remove();b.remove();a.replaceWith(t.content)})(document.currentScript)',
].join('')

/** `streamScript`'s source for a Content Security Policy's `script-src`. */
export const streamScriptHash = "'sha256-l/6acSwh/FpbVI+zXC966Q8OmMHanpXQRBOZRNc60eA='"

/** Apply an unconsumed swap only inside its original routed root. */
export const swapIn = (t: HTMLTemplateElement): void => {
  const root = t.parentNode
  if (!root) return
  const doc = t.ownerDocument
  const id = t.dataset.sleekSwap
  if (t.nextElementSibling?.tagName === 'SCRIPT') t.nextElementSibling.remove()
  t.remove()
  if (!root.isConnected) return
  const walker = doc.createTreeWalker(root, 128)
  let start: Comment | null
  while ((start = walker.nextNode() as Comment | null) && start.data !== `sleek-p:${id}`);
  if (!start) return
  let end = start.nextSibling
  while (end && !(end.nodeType === 8 && (end as Comment).data === `/sleek-p:${id}`)) end = end.nextSibling
  if (!end) return
  if (t.dataset.sleekTo) return location.replace(t.dataset.sleekTo)
  for (const patch of t.content.querySelectorAll<HTMLTemplateElement>('template[data-sleek-head]')) {
    const el = patch.content.firstElementChild!
    const key = JSON.parse(patch.dataset.sleekHead!) as Record<string, string> | null
    const old = [...doc.head.children].find((x) =>
      key
        ? x.localName === el.localName && Object.keys(key).every((n) => x.getAttribute(n) === key[n])
        : x.isEqualNode(el),
    )
    if (patch.hasAttribute('data-sleek-drop')) old?.remove()
    else if (old && key) old.replaceWith(el)
    else doc.head.append(el)
    patch.remove()
  }
  if (t.dataset.sleekTerminal !== undefined) {
    const marker = root.querySelector(':scope > template[data-sleek-rewrite]')
    root.replaceChildren(t.content)
    if (marker) root.prepend(marker)
    return
  }
  while (start.nextSibling !== end) start.nextSibling!.remove()
  end.remove()
  start.replaceWith(t.content)
}

const changes = (before: ReturnType<typeof headWinners>, after: ReturnType<typeof headWinners>) => {
  let html = ''
  for (const [key, tag] of new Map([...before, ...after])) {
    if (before.get(key) === after.get(key)) continue
    const attrs = keyAttrs(tag.tag, tag.attrs)
    html += `<template data-sleek-head="${escape(JSON.stringify(attrs))}"${after.has(key) ? '' : ' data-sleek-drop'}>${tagHtml(tag)}</template>`
  }
  return html
}

const chunk = (id: string, html: string, attributes = '') =>
  `<template data-sleek-swap="${id}"${attributes}>${html}</template><script>${streamScript}</script>`

type StreamOutcome = 'complete' | 'interrupted' | 'missing' | 'redirect' | 'failed'

/** Callbacks for shell Metadata, route changes and the final outcome of a streamed render. */
export interface StreamOptions<R = never> extends RunOptions {
  /** Rendering can finish with a fallback still visible. Only complete includes every swap and transfer. */
  readonly onOutcome?: (state: StreamOutcome) => void
  /** Return settled control to the caller before it constructs the response. */
  readonly shellControl?: (cause: Cause.Cause<unknown>) => boolean
  /** A missing page replaces the entire routed root, not just its fallback. */
  readonly missingOn?: (cause: Cause.Cause<unknown>) => Effect.Effect<Node, unknown, R> | undefined
  /** Receives only the shell's Head tags, before the stream resolves. */
  readonly onHead?: (html: string) => void
  readonly navigateOn?: (cause: Cause.Cause<unknown>) => string | undefined
}

/** Sends the shell first, then each ready boundary with its Head changes, followed by hydration state. */
export const renderToStream = <E, A, LE = never>(
  app: Effect.Effect<Node, E, A>,
  opts: { layer: Layer.Layer<Exclude<A, Store | Streaming>, LE, never> } & StreamOptions<A>,
): Promise<ReadableStream<string>> => {
  const store: AtomStore = makeAtomStore({ scheduleTask: () => {} })
  const head: Array<HeadMark> = []
  const registry = new RenderRegistry()
  const c: Collector = { store, head, registry }
  return new Promise((resolve, reject) => {
    let out!: ReadableStreamDefaultController<string>
    let sent = false
    let cancelled = false
    let outcome: StreamOutcome | undefined
    let notify = opts.onOutcome
    const finish = (state: StreamOutcome) => {
      const observer = notify
      notify = undefined
      observer?.(state)
    }
    const stream = new ReadableStream<string>({
      start: (controller) => void (out = controller),
      cancel: () => {
        cancelled = true
        finish('interrupted')
        return Effect.runPromise(registry.interrupt())
      },
    })
    const program = Effect.gen(function* () {
      const node = yield* app
      const transfer = yield* Effect.serviceOption(Transfer)
      const shell = serializeAll([node], c)
      if (opts.shellControl) {
        for (const boundary of registry.values()) {
          const exit = boundary.fiber?.pollUnsafe()
          if (exit && Exit.isFailure(exit) && opts.shellControl(exit.cause)) {
            yield* registry.interrupt()
            return yield* Effect.failCause(exit.cause)
          }
        }
      }
      out.enqueue(shell)
      opts.onHead?.(headHtml(head))
      sent = true
      resolve(stream)
      const shown = new Set([0])
      while (!cancelled) {
        const ready = [...registry].filter(([, b]) => b.fiber && shown.has(b.parent))
        if (!ready.length) break
        const [id, exit] = yield* Effect.raceAll(
          ready.map(([id, b]) => Effect.map(Fiber.await(b.fiber!), (exit) => [id, exit] as const)),
        )
        if (cancelled) return
        const boundary = registry.get(id)!
        registry.delete(id)
        const key = `${registry.identity}:${id}`
        if (Exit.isSuccess(exit)) {
          shown.add(id)
          const from = head.indexOf(boundary.start)
          if (from < 0) {
            outcome ??= 'interrupted'
            continue
          }
          const marks: HeadMark[] = []
          const html = serializeAll([exit.value], { ...c, head: marks })
          // Replace the fallback at its tree position, regardless of which sibling finished first.
          const before = headWinners(head)
          head.splice(from, head.indexOf(boundary.end) - from + 1, ...marks)
          out.enqueue(chunk(key, html + changes(before, headWinners(head))))
          continue
        }
        if (Cause.hasInterruptsOnly(exit.cause)) {
          outcome ??= 'interrupted'
          continue
        }
        const to = opts.navigateOn?.(exit.cause)
        if (to !== undefined) {
          outcome ??= 'redirect'
          out.enqueue(chunk(key, '', ` data-sleek-to="${escape(to)}"`))
          continue
        }
        const missing = opts.missingOn?.(exit.cause)
        if (!missing) {
          outcome ??= 'failed'
          opts.onError?.(exit.cause)
          continue
        }
        outcome ??= 'missing'
        yield* registry.interrupt()
        const marks: HeadMark[] = []
        const html = serializeAll([yield* missing], { ...c, head: marks })
        const delta = changes(headWinners(head), headWinners(marks))
        if (!cancelled)
          out.enqueue(chunk(key, `<template data-sleek-not-found></template>${html}${delta}`, ' data-sleek-terminal'))
        return
      }
      const state = payload(Option.isSome(transfer) ? transfer.value.dehydrate() : undefined)
      if (state && !cancelled) out.enqueue(state)
    }).pipe(
      Effect.provideService(Store, store),
      Effect.provideService(Frame, makeFrame()),
      Effect.provideService(Streaming, registry.under(0)),
      Effect.provide(opts.layer as Layer.Layer<any, LE, never>),
    )
    Effect.runPromiseExitWith(opts.runtime ?? Context.empty())(program as Effect.Effect<void, unknown>)
      .then((exit) => {
        if (cancelled) return
        finish(
          Exit.isFailure(exit)
            ? Cause.hasInterruptsOnly(exit.cause)
              ? 'interrupted'
              : 'failed'
            : (outcome ?? (registry.size ? 'interrupted' : 'complete')),
        )
        if (!sent) return nodeOrThrow(exit as Exit.Exit<never, unknown>, opts.onError)
        if (Exit.isSuccess(exit)) return out.close()
        opts.onError?.(exit.cause)
        out.error(Cause.squash(exit.cause))
      })
      .catch(reject)
      .finally(() => Effect.runPromise(registry.interrupt()))
      .finally(() => store.dispose())
  })
}
