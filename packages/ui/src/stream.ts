import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { Cause, Effect, Exit, Fiber, type Layer, Option, Runtime } from 'effect'
import { nodeOrThrow, type RunOptions } from './component'
import type { Node } from './node'
import { Frame, makeFrame, Store } from './reactive'
import { type Collector, type HeadMark, headHtml, payload, serializeAll } from './string'
import { Streaming, type StreamRegistry } from './streaming'
import { type StateTransfer, Transfer } from './transfer'

/**
 * Runs once per streamed boundary, right after its `<template data-sleek-swap>`: moves the content over the fallback
 * between the boundary's `sleek-p` markers, or follows `data-sleek-to`. A fixed string, so a Content Security Policy
 * allows it by hash (`streamScriptHash`). `swapIn` is the same steps for the browser to run on what is left.
 */
export const streamScript =
  '(function(s){var t=s.previousElementSibling,d=t.dataset,i=d.sleekSwap;s.remove();if(d.sleekTo)return location.replace(d.sleekTo);var w=document.createTreeWalker(document,128),a,n;while((a=w.nextNode())&&a.data!=="sleek-p:"+i);if(!a)return;while((n=a.nextSibling)&&!(n.nodeType===8&&n.data==="/sleek-p:"+i))n.remove();n&&n.remove();a.replaceWith(t.content);t.remove()})(document.currentScript)'

/** `streamScript`'s `'sha256-…'` source, for a Content Security Policy's `script-src`. */
export const streamScriptHash = "'sha256-rWN+bqJGSimDFzHo1sRv4ntBUBE4/KVgPXxd5Lcp0tU='"

/** Applies a streamed boundary's template the way `streamScript` does; `hydrateMount` runs it on any left over. */
export const swapIn = (t: HTMLTemplateElement): void => {
  const id = t.dataset.sleekSwap
  if (t.nextElementSibling?.tagName === 'SCRIPT') t.nextElementSibling.remove()
  if (t.dataset.sleekTo) return location.replace(t.dataset.sleekTo)
  const root = t.getRootNode() as Document | Element
  const walker = (t.ownerDocument ?? document).createTreeWalker(root, 128)
  let start: Comment | null = null
  while ((start = walker.nextNode() as Comment | null) && start.data !== `sleek-p:${id}`);
  if (!start) return void t.remove()
  let n: ChildNode | null
  while ((n = start.nextSibling) && !(n.nodeType === 8 && (n as Comment).data === `/sleek-p:${id}`)) n.remove()
  n?.remove()
  start.replaceWith(t.content)
  t.remove()
}

/** The chunk that puts boundary `id`'s content in place, or sends the browser to `to`. */
const chunk = (id: number, html: string, to?: string) =>
  `<template data-sleek-swap="${id}"${to === undefined ? '' : ` data-sleek-to="${to.replace(/["&<>]/g, encodeURIComponent)}"`}>${html}</template><script>${streamScript}</script>`

/** `renderToStream` options: `RunOptions` plus how a boundary's failure becomes a navigation. */
export interface StreamOptions extends RunOptions {
  /** Receives the shell's `Head` tags' markup for the document head, before the stream resolves. */
  readonly onHead?: (html: string) => void
  /** A boundary's failure that should send the browser elsewhere (a router redirect): its target, else undefined. */
  readonly navigateOn?: (cause: Cause.Cause<unknown>) => string | undefined
}

/**
 * Streaming string renderer. Resolves once the shell (everything outside `<Pending stream>` contents) has rendered,
 * with a stream whose first chunk is the shell, each boundary's fallback in place; then one chunk per boundary as its
 * content resolves, in the order they finish (a boundary inside another after it); then the hydration payload. It
 * rejects like `renderToString` when the shell fails. A boundary whose content fails keeps its fallback and goes to
 * `onError`, unless `navigateOn` turns the failure into a navigation. `Head` tags inside a boundary are not sent.
 */
export const renderToStream = <E, A, LE = never>(
  app: Effect.Effect<Node, E, A>,
  opts: { layer: Layer.Layer<Exclude<A, Store | Streaming>, LE, never> } & StreamOptions,
): Promise<ReadableStream<string>> => {
  const store: AtomStore = makeAtomStore({ scheduleTask: () => {} })
  const head: Array<HeadMark> = []
  const c: Collector = { store, onError: opts.onError, head }
  const fibers = new Map<number, { parent: number; fiber?: Fiber.RuntimeFiber<Node, unknown> }>()
  let last = 0
  const registry = (parent: number): StreamRegistry => ({
    reserve: () => (fibers.set(++last, { parent }), last),
    set: (id, fiber) => void (fibers.get(id)!.fiber = fiber),
    under: registry,
  })
  return new Promise((resolve, reject) => {
    let out!: ReadableStreamDefaultController<string>
    let sent = false
    const stream = new ReadableStream<string>({
      start: (controller) => void (out = controller),
      cancel: () => void Effect.runFork(Fiber.interruptAll([...fibers.values()].flatMap((f) => f.fiber ?? []))),
    })
    const program = Effect.gen(function* () {
      let transfer = Option.none<StateTransfer>()
      const node = yield* app
      transfer = yield* Effect.serviceOption(Transfer)
      out.enqueue(serializeAll([node], c))
      opts.onHead?.(headHtml(head))
      // Head tags inside a boundary arrive after the document head was sent: the browser's `Head` sets them.
      head.length = 0
      sent = true
      resolve(stream)
      const shown = new Set([0])
      for (;;) {
        // A boundary's chunk goes once the one around it was sent, so its markers are in the document.
        const ready = [...fibers].filter(([, f]) => f.fiber && shown.has(f.parent))
        if (ready.length === 0) break
        const [id, exit] = yield* Effect.raceAll(
          ready.map(([id, f]) => Effect.map(Fiber.await(f.fiber!), (exit) => [id, exit] as const)),
        )
        fibers.delete(id)
        shown.add(id)
        if (Exit.isSuccess(exit)) {
          out.enqueue(chunk(id, serializeAll([exit.value], c)))
          continue
        }
        if (Cause.isInterruptedOnly(exit.cause)) continue
        const to = opts.navigateOn?.(exit.cause)
        if (to !== undefined) out.enqueue(chunk(id, '', to))
        else opts.onError?.(exit.cause)
      }
      const state = payload(Option.isSome(transfer) ? transfer.value.dehydrate() : undefined)
      if (state) out.enqueue(state)
    }).pipe(
      Effect.provideService(Store, store),
      Effect.provideService(Frame, makeFrame()),
      Effect.provideService(Streaming, registry(0)),
      Effect.provide(opts.layer as Layer.Layer<any, LE, never>),
    )
    Runtime.runPromiseExit(opts.runtime ?? Runtime.defaultRuntime)(program as Effect.Effect<void, unknown>)
      .then((exit) => {
        if (!sent) return nodeOrThrow(exit as Exit.Exit<never, unknown>, opts.onError)
        if (Exit.isSuccess(exit)) return out.close()
        opts.onError?.(exit.cause)
        out.error(Cause.squash(exit.cause))
      })
      .catch(reject)
      // A failed or cancelled render leaves no boundary running.
      .finally(() => Effect.runPromise(Fiber.interruptAll([...fibers.values()].flatMap((f) => f.fiber ?? []))))
      .finally(() => store.dispose())
  })
}
