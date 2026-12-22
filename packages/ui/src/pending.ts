import { Cause, Context, Effect, Exit, Fiber, Option, Scope } from 'effect'
import { type Child, Fragment } from './jsx-runtime.js'
import type { Node } from './node.js'
import {
  Collector,
  Frame,
  makeFrame,
  owned,
  pendingOf,
  Reads,
  RenderScope,
  type RunFrame,
  scopedRun,
  type Slots,
  useLocal,
  counted,
  endScope,
} from './reactive.js'
import { Streaming, streamedOf } from './streaming.js'

/**
 * Resolved content: moved into the slot by the content fiber, emitted as is by later runs; its node owns the content scope.
 * `cause` is a failed fork, raised once by the slot-set re-run (to `onError`); the previous content stays.
 */
interface Content {
  readonly node?: Node
  readonly frame?: RunFrame
  readonly props: object
  readonly cause?: Cause.Cause<unknown>
}

// The latest fork per content slot tree; an older or disposed fork writes nothing.
interface Fork {
  readonly props: object
  readonly scope: Scope.Closeable
  done: boolean
}
const forks = new WeakMap<Slots, Fork>()
// Failed content whose cause was raised: a later run with the same props forks again instead of replaying it.
const raised = new WeakSet<Content>()

// Content slots live under the Pending's own slots, so they survive its re-runs and go when it is disposed.
const contentSlots = (f: RunFrame): Slots => {
  ;(f.seen ??= new Set()).add('content')
  const kids = (f.owner.kids ??= new Map())
  let s = kids.get('content')
  if (!s) {
    kids.set('content', (s = { atoms: [], releases: [], done: false }))
    ;(f.pending ??= []).push(['content', s])
  }
  return s
}

/**
 * On during `hydrateMount`'s first run: a Pending resolves its content inline (the server awaited it), no fallback.
 * A mutable cell, not a value: re-runs capture their context, and must see it off once the adopt is done.
 */
export const Hydrating = Context.Reference<HydratingCell>('@sleekstack/ui/Hydrating', {
  defaultValue: () => ({ on: false }),
})

export interface HydratingCell {
  on: boolean
}

const closeScope = (scope: Scope.Closeable) => Effect.runFork(endScope(scope, Exit.void))

/**
 * `<Pending fallback={…}>…</Pending>`: renders `fallback` until `children` resolve, then the content in the same place.
 * Content runs in a fiber of its own, in a scope and frame the Pending owns; a re-run keeps resolved content on screen
 * until the replacement resolves. With `stream`, a streaming server render (`renderToStream`) sends the fallback with
 * the page and the content once it resolves; any other server render waits for the content.
 */
export const Pending = (props: {
  fallback: Child
  children?: Child
  stream?: boolean
}): Effect.Effect<Node, never, never> =>
  Effect.flatMap(RenderScope, (rs) =>
    // No `RenderScope` (renderToString): content runs inline and is awaited; the fallback is never emitted.
    // Hydrating: the server emitted no instance host for a Pending, so its reads are kept off the instance (a scratch
    // collector); the content slot is still allocated, so later re-runs line up.
    rs
      ? Effect.flatMap(Hydrating, (h) =>
          h.on ? Effect.provideService(live(props), Collector, new Reads(props)) : live(props),
        )
      : Effect.flatMap(Effect.serviceOption(Streaming), (s) =>
          props.stream && Option.isSome(s)
            ? streamed(props, s.value)
            : Effect.map(
                Fragment({ children: props.children }),
                (n) => (pendingOf.set(n, { fallback: props.fallback, content: props.children }), n),
              ),
        ),
  ) as Effect.Effect<Node, never, never>

// The content runs in a fiber of its own, sent after the shell; the shell gets the fallback, marked with its id.
const streamed = (props: { fallback: Child; children?: Child }, registry: Streaming['Service']) =>
  Effect.suspend(() => {
    const id = registry.reserve()
    const content = Effect.provideService(Fragment({ children: props.children }), Streaming, registry.under(id))
    return Effect.flatMap(Effect.forkDetach(content, { startImmediately: true }), (fiber) => {
      registry.set(id, fiber)
      return Effect.map(Fragment({ children: props.fallback }), (n) => (streamedOf.set(n, id), n))
    })
  })

const live = (props: { fallback: Child; children?: Child }) =>
  Effect.flatMap(useLocal<Content | undefined>(undefined), ([content, set]) =>
    Effect.flatMap(Effect.all([Frame, Hydrating]), ([frame, hydrating]) => {
      const f = frame!
      const slots = contentSlots(f)
      const info = { fallback: props.fallback, content: props.children }
      // Discriminator: the instance's own `rerun` (fired by the slot set) passes the same props object, so stored content
      // for these props is emitted without forking; a fresh run (first mount, parent re-run) has new props and forks.
      if (
        (content !== undefined && raised.has(content)) ||
        (content?.props !== props && forks.get(slots)?.props !== props)
      ) {
        // Supersede: latest wins, so an unfinished older fork is interrupted with its scope.
        const prev = forks.get(slots)
        if (prev && !prev.done) closeScope(prev.scope)
        const scope = Effect.runSync(Scope.make())
        const fork: Fork = { props, scope, done: false }
        forks.set(slots, fork)
        // Dispose (unmount, key change) closes the scope, interrupting the fiber, and retires the fork in the same tick.
        // ponytail: a successful fork keeps its closer until the Pending is disposed; prune on commit if forks get frequent.
        const release = () => (forks.get(slots) === fork && forks.delete(slots), closeScope(scope))
        slots.releases.push(release)
        const cframe = makeFrame(slots, `${f.id}/content`, f.depth)
        let resolved: Content | undefined
        const run = Fragment({ children: props.children }).pipe(
          Effect.provideService(Collector, undefined),
          Effect.provideService(Frame, cframe),
          Effect.provideService(RenderScope, scope),
          Effect.onExit((exit) =>
            Effect.sync(() => {
              fork.done = true
              const latest = forks.get(slots) === fork
              if (latest && Exit.isSuccess(exit))
                return set((resolved = { node: owned(exit.value, scope), frame: cframe, props }))
              closeScope(scope)
              // A failed fork's scope is closed: drop its closer, so repeated resets do not accumulate them.
              const i = slots.releases.indexOf(release)
              if (i >= 0) slots.releases.splice(i, 1)
              if (latest && Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
                set((c) => ({ ...c, props, cause: exit.cause }))
            }),
          ),
        )
        // Hydrating: the server markup holds the resolved content, so it is awaited here and emitted on the first run.
        if (hydrating.on)
          return Effect.flatMap(Effect.exit(run), (exit) =>
            Exit.isFailure(exit) ? Effect.failCause(exit.cause) : emit(resolved, info, props),
          )
        // Started at once, as a fiber's first run was in Effect 3: content that needs no wait is set before this run ends.
        return Effect.flatMap(Effect.map(Effect.forkDetach(run, { startImmediately: true }), counted), (fiber) =>
          Effect.flatMap(
            Scope.addFinalizer(
              scope,
              Effect.sync(() => fiber.interruptUnsafe()),
            ),
            () => emit(content, info, props),
          ),
        )
      }
      // The slot-set re-run of a failed fork raises its cause through the instance's handlers.
      if (content?.cause && content.props === props) return (raised.add(content), Effect.failCause(content.cause))
      return emit(content, info, props)
    }),
  )

// Resolved content (current or previous) stays on screen; only a Pending with none yet shows the fallback.
const emit = (
  content: Content | undefined,
  info: { fallback: Child; content: Child },
  props: { fallback: Child },
): Effect.Effect<Node, any, any> =>
  content?.node
    ? Effect.sync(() => (pendingOf.set(content.node!, { ...info, frame: content.frame }), content.node!))
    : Effect.map(scopedRun(Fragment({ children: props.fallback })), (n) => (pendingOf.set(n, info), n))
