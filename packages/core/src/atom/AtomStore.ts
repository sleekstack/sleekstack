/**
 * packages/core/src/atom/AtomStore.ts
 *
 * Holds atom state (effect-atom's Registry, modeled on internal/registry.ts). Writes push
 * invalidation (children marked "check"); reads pull the recompute, once per node, and a node
 * recomputes only when a dependency's version changed.
 */

import { Cause, Context, Effect, Equal, Exit, Fiber, Scope } from 'effect'
import { AtomCycle } from '../errors.js'
import type { Atom, BuildContext, Writable, WriteContext } from './Atom.js'

/** Options for {@link makeAtomStore}. */
export interface AtomStoreOptions {
  /** Context Effect and Stream atoms run with. Defaults to an empty Context. */
  readonly context?: Context.Context<any>
  /** Receives finalizer and scope-close failures. Defaults to `console.error`. */
  readonly onFinalizerError?: (error: unknown) => void
  /** Schedules idle-node removal. Defaults to `queueMicrotask`. */
  readonly scheduleTask?: (task: () => void) => void
  /** Idle time (ms) before an unused node is removed. Defaults to none (removed after one task). */
  readonly defaultIdleTTL?: number
}

/** Atom state container: one per scope. */
export interface AtomStore {
  /** Reads an atom's current value. */
  readonly get: <A>(atom: Atom<A>) => A
  /** Writes a writable atom. */
  readonly set: <R, W>(atom: Writable<R, W>, value: W) => void
  /** Writes `f(current)`. */
  readonly update: <R>(atom: Writable<R, R>, f: (value: R) => R) => void
  /** Calls `listener` when the atom's value changes; returns an unsubscribe function. */
  readonly subscribe: <A>(atom: Atom<A>, listener: () => void, options?: { readonly immediate?: boolean }) => () => void
  /** Keeps the atom built with a no-op subscription; returns the unmount function. */
  readonly mount: <A>(atom: Atom<A>) => () => void
  /** Holds the node (no subscription) until the returned release function runs. */
  readonly retain: <A>(atom: Atom<A>) => () => void
  /** Re-runs the atom, interrupting its in-flight build. */
  readonly refresh: <A>(atom: Atom<A>) => void
  /** Runs `f` and notifies subscribers once afterwards. */
  readonly batch: (f: () => void) => void
  /** Interrupts every build, runs every finalizer, and drops all nodes. */
  readonly dispose: () => Promise<void>
}

type State = 'uninit' | 'valid' | 'check' | 'dirty'

interface Node {
  readonly atom: Atom<any>
  state: State
  value: unknown
  version: number
  notified: number
  computing: boolean
  deps: Map<Node, number>
  children: Set<Node>
  listeners: Set<() => void>
  /** Snapshot of `listeners` for a notify round; dropped on subscribe/unsubscribe. */
  lsnap?: Array<() => void>
  retains: number
  finalizers: Array<() => void>
  removalQueued: boolean
  bucket: Set<Node> | undefined
  /** The write context handed to `atom.write`, built on first write. */
  wctx?: WriteContext<any>
  /** The build context handed to `atom.read`; its closures only reach the node, so every recompute reuses it. */
  bctx?: BuildContext
  /** In `pending` (a node is queued once per round). */
  queued?: boolean
}

const BUCKET_MS = 50

const notify = (node: Node) => {
  for (const l of (node.lsnap ??= [...node.listeners])) l()
}

// Shared by every node that has not yet needed its own; never mutated (the add/push sites swap in a real one first).
const NO_DEPS: Map<Node, number> = new Map()
const NO_NODES: Set<Node> = new Set()
const NO_LISTENERS: Set<() => void> = new Set()
const NO_FINALIZERS: Array<() => void> = []

// A value that implements `Equal` (a `Data` class) compares by it; anything else by identity, so a new array or plain
// object always notifies (Effect 4's `Equal.equals` would compare those by structure).
const differs = (a: unknown, b: unknown): boolean =>
  Equal.isEqual(a) && Equal.isEqual(b) ? !Equal.equals(a, b) : !Object.is(a, b)

/** Creates an {@link AtomStore}. */
export const makeAtomStore = (options: AtomStoreOptions = {}): AtomStore => {
  const context = options.context ?? Context.empty()
  const onFinalizerError = options.onFinalizerError ?? ((e: unknown) => console.error(e))
  const scheduleTask = options.scheduleTask ?? queueMicrotask
  const nodes = new Map<Atom<any>, Node>()
  // Identifies this store in `atom.$owner`. A copied atom (`keepAlive`) carries the original's slot, so a hit also checks `node.atom`.
  const owner = {}
  let pending: Node[] = []
  const enqueue = (node: Node) => {
    if (node.queued) return
    node.queued = true
    pending.push(node)
  }
  const closing = new Set<Promise<void>>()
  const buckets = new Map<number, { nodes: Set<Node>; timer: ReturnType<typeof setTimeout> }>()
  const stack: Node[] = []
  let batchDepth = 0

  const ensure = (atom: Atom<any>): Node => {
    if (atom.$owner === owner) {
      const hit = atom.$node as Node
      if (hit.atom === atom) return hit
    }
    let node = nodes.get(atom)
    if (!node) {
      node = {
        atom,
        state: 'uninit',
        value: undefined,
        version: 0,
        notified: 0,
        computing: false,
        deps: NO_DEPS,
        children: NO_NODES,
        listeners: NO_LISTENERS,
        retains: 0,
        finalizers: NO_FINALIZERS,
        removalQueued: false,
        bucket: undefined,
      }
      // A value atom starts valid with its constant (as its first pull would set it).
      if (atom.initial !== undefined) {
        node.state = 'valid'
        node.value = atom.initial.value
        node.version = 1
      }
      nodes.set(atom, node)
      atom.$owner = owner
      atom.$node = node
      scheduleRemoval(node)
    }
    return node
  }

  const runFinalizers = (node: Node) => {
    const fs = node.finalizers
    if (fs === NO_FINALIZERS) return
    node.finalizers = NO_FINALIZERS
    for (let i = fs.length - 1; i >= 0; i--) {
      try {
        fs[i]!()
      } catch (e) {
        onFinalizerError(e)
      }
    }
  }

  // visited per traversal: a node left 'check'/'dirty' by a failed pull still forwards to its descendants
  const markChildren = (node: Node, visited?: Set<Node>) => {
    if (node.children.size === 0) return
    visited ??= new Set<Node>()
    for (const child of node.children) {
      if (visited.has(child)) continue
      visited.add(child)
      enqueue(child)
      if (child.state === 'valid') child.state = 'check'
      markChildren(child, visited)
    }
  }

  const flush = () => {
    if (batchDepth > 0) return
    while (pending.length > 0) {
      const batch = pending
      pending = []
      for (const node of batch) node.queued = false
      for (const node of batch) {
        // nodes holding a build (fibers, finalizers) are pulled too, so invalidation interrupts them
        if ((node.listeners.size === 0 && node.finalizers.length === 0) || nodes.get(node.atom) !== node) continue
        try {
          pull(node)
        } catch {
          /* listeners re-read and see the error */
        }
        if (node.version === node.notified && node.state === 'valid') continue
        node.notified = node.version
        notify(node)
      }
    }
  }

  const invalidate = (node: Node) => {
    node.state = 'dirty'
    runFinalizers(node)
    enqueue(node)
    markChildren(node)
    flush()
  }

  const setValue = (node: Node, value: unknown) => {
    const changed = node.state === 'uninit' || differs(node.value, value)
    node.state = 'valid' // an explicit write supersedes a pending recompute
    if (!changed) return
    node.value = value
    node.version++
    // A leaf with listeners and no resource, written outside a batch with nothing queued: notify directly, no queue round.
    if (node.children.size === 0 && node.finalizers.length === 0 && batchDepth === 0 && pending.length === 0) {
      if (node.listeners.size === 0) return
      node.notified = node.version
      notify(node)
      return
    }
    // `flush` only pulls a node something listens to or built a resource for.
    if (node.listeners.size > 0 || node.finalizers.length > 0) enqueue(node)
    markChildren(node)
    flush()
  }

  const addFinalizer = (node: Node, f: () => void) => {
    if (node.finalizers === NO_FINALIZERS) node.finalizers = []
    node.finalizers.push(f)
  }

  const buildContext = (node: Node): BuildContext => {
    const get = <A>(atom: Atom<A>): A => {
      const parent = ensure(atom)
      if (parent.computing) {
        const path = [...stack.slice(stack.indexOf(parent)), parent].map((n) => n.atom.label)
        throw new AtomCycle({ path, message: `Atom read cycle: ${path.join(' -> ')}` })
      }
      // edge first, so a read that throws still re-runs this node when the parent recovers
      const seen = parent.version
      if (node.deps === NO_DEPS) node.deps = new Map()
      node.deps.set(parent, seen)
      if (parent.children === NO_NODES) parent.children = new Set()
      parent.children.add(node)
      cancelRemoval(parent)
      pull(parent)
      if (parent.version !== seen) node.deps.set(parent, parent.version)
      return parent.value as A
    }
    return Object.assign(get, {
      get,
      self: <A>() => (node.state === 'uninit' ? undefined : (node.value as A)),
      setSelf: (value: unknown) => setValue(node, value),
      refresh: (atom: Atom<any>) => refresh(atom),
      refreshSelf: () => invalidate(node),
      addFinalizer: (f: () => void) => {
        addFinalizer(node, f)
      },
      fork: <A, E>(effect: Effect.Effect<A, E, any>, onExit: (exit: Exit.Exit<A, E>) => void) => {
        const scope = Effect.runSync(Scope.make())
        const fiber = Effect.runFork(effect.pipe(Scope.provide(scope), Effect.provide(context)) as Effect.Effect<A, E>)
        let active = true
        addFinalizer(node, () => {
          active = false
          const running = fiber.pollUnsafe() === undefined
          const report = (exit: Exit.Exit<unknown, unknown>) => {
            if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) onFinalizerError(Cause.squash(exit.cause))
          }
          const done: Promise<void> = Effect.runPromise(
            Effect.andThen(Fiber.interrupt(fiber), Fiber.await(fiber)).pipe(
              Effect.tap((exit) =>
                Effect.sync(() => {
                  if (running) report(exit)
                }),
              ),
              Effect.andThen(Effect.exit(Scope.close(scope, Exit.void))),
              Effect.tap((exit) => Effect.sync(() => report(exit))),
            ),
          )
            .then(() => {})
            .finally(() => closing.delete(done))
          closing.add(done)
        })
        const exit = fiber.pollUnsafe()
        if (exit) return exit
        fiber.addObserver((exit) => {
          if (active) onExit(exit)
        })
        return undefined
      },
    })
  }

  const recompute = (node: Node) => {
    runFinalizers(node)
    // Edges are diffed after the read: a parent read again keeps its edge, so it is never scheduled for removal.
    const previous = node.deps
    node.deps = new Map()
    node.computing = true
    stack.push(node)
    let value: unknown
    try {
      value = node.atom.read((node.bctx ??= buildContext(node)))
    } finally {
      node.computing = false
      stack.pop()
      for (const parent of previous.keys())
        if (!node.deps.has(parent)) {
          parent.children.delete(node)
          scheduleRemoval(parent)
        }
    }
    if (node.state === 'uninit' || differs(node.value, value)) {
      node.value = value
      node.version++
    }
    node.state = 'valid'
  }

  const pull = (node: Node) => {
    if (node.state === 'valid') return
    if (node.state === 'check') {
      for (const [parent, version] of node.deps) {
        pull(parent)
        if (parent.version !== version) {
          node.state = 'dirty'
          break
        }
      }
      if (node.state === 'check') {
        node.state = 'valid'
        return
      }
    }
    recompute(node)
  }

  const removable = (node: Node) =>
    !node.atom.keepAlive && node.listeners.size === 0 && node.children.size === 0 && node.retains === 0

  const remove = (node: Node) => {
    if (nodes.get(node.atom) !== node) return
    nodes.delete(node.atom)
    unslot(node)
    runFinalizers(node)
    for (const parent of node.deps.keys()) {
      parent.children.delete(node)
      scheduleRemoval(parent)
    }
  }

  const unslot = (node: Node) => {
    if (node.atom.$node === node) {
      node.atom.$owner = undefined
      node.atom.$node = undefined
    }
  }

  const cancelRemoval = (node: Node) => {
    node.bucket?.delete(node)
    node.bucket = undefined
  }

  const removals: Node[] = []
  const drainRemovals = () => {
    const batch = removals.splice(0)
    for (const node of batch) {
      node.removalQueued = false
      if (removable(node)) remove(node)
    }
  }

  function scheduleRemoval(node: Node) {
    if (!removable(node)) return
    const ttl = node.atom.idleTTL ?? options.defaultIdleTTL
    if (ttl === undefined || ttl <= 0) {
      if (node.removalQueued) return
      node.removalQueued = true
      // One task per tick removes every node queued in it, in queue order.
      if (removals.push(node) === 1) scheduleTask(drainRemovals)
      return
    }
    cancelRemoval(node)
    const at = Math.ceil((Date.now() + ttl) / BUCKET_MS) * BUCKET_MS
    let bucket = buckets.get(at)
    if (!bucket) {
      const created = {
        nodes: new Set<Node>(),
        timer: setTimeout(() => {
          buckets.delete(at)
          for (const n of created.nodes) {
            n.bucket = undefined
            if (removable(n)) remove(n)
          }
        }, at - Date.now()),
      }
      bucket = created
      buckets.set(at, bucket)
    }
    bucket.nodes.add(node)
    node.bucket = bucket.nodes
  }

  const get = <A>(atom: Atom<A>): A => {
    const node = ensure(atom)
    pull(node)
    return node.value as A
  }

  const writeContext = <R>(node: Node): WriteContext<R> => ({
    get,
    set: (atom, value) => set(atom, value),
    setSelf: (value) => setValue(node, value),
    refreshSelf: () => invalidate(node),
  })

  const set = <R, W>(atom: Writable<R, W>, value: W) => {
    const node = ensure(atom)
    if (node.state !== 'valid')
      try {
        pull(node)
      } catch {
        /* the write may replace a failing value */
      }
    // A value atom's write is `setSelf`, one step that flushes itself: no write context, no batch.
    if (atom.initial !== undefined) return setValue(node, value)
    batchDepth++
    try {
      atom.write((node.wctx ??= writeContext<R>(node)) as WriteContext<R>, value)
    } finally {
      batchDepth--
      flush()
    }
  }

  const subscribe = <A>(atom: Atom<A>, listener: () => void, opts?: { readonly immediate?: boolean }) => {
    const node = ensure(atom)
    // The same function subscribed twice needs distinct entries, so the second gets a wrapper.
    const l = node.listeners.has(listener) ? () => listener() : listener
    if (node.listeners === NO_LISTENERS) node.listeners = new Set()
    node.listeners.add(l)
    node.lsnap = undefined
    cancelRemoval(node)
    try {
      pull(node)
    } catch {
      /* surfaced on read */
    }
    node.notified = node.version
    if (opts?.immediate) l()
    return () => {
      node.listeners.delete(l)
      node.lsnap = undefined
      scheduleRemoval(node)
    }
  }

  const refresh = <A>(atom: Atom<A>) => {
    const node = nodes.get(atom)
    if (node) invalidate(node)
  }

  const batch = (f: () => void) => {
    batchDepth++
    try {
      f()
    } finally {
      batchDepth--
      flush()
    }
  }

  const store: AtomStore = {
    get,
    set,
    update: (atom, f) => set(atom, f(get(atom))),
    subscribe,
    mount: (atom) => subscribe(atom, () => {}),
    retain: (atom) => {
      const node = ensure(atom)
      node.retains++
      cancelRemoval(node)
      let released = false
      return () => {
        if (released) return
        released = true
        node.retains--
        scheduleRemoval(node)
      }
    },
    refresh,
    batch,
    dispose: async () => {
      for (const { timer } of buckets.values()) clearTimeout(timer)
      buckets.clear()
      for (const node of [...nodes.values()]) {
        nodes.delete(node.atom)
        unslot(node)
        runFinalizers(node)
      }
      await Promise.all([...closing])
    },
  }
  return store
}
