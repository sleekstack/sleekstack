import { hydrateMount, mount, type Mounted, type Node, type Store } from '@sleekstack/ui'
import type { Cause, Effect, Layer } from 'effect'

type MountOptions = Parameters<typeof mount>[1]

export interface RenderOptions<A, LE> {
  readonly layer: Layer.Layer<Exclude<A, Store>, LE, never>
  /** Server HTML (from `renderToString`) to hydrate instead of mounting fresh. */
  readonly hydrate?: string
  readonly store?: MountOptions['store']
  readonly onError?: (cause: Cause.Cause<unknown>) => void
}

export interface Rendered {
  /** A `div` attached to `document.body`, removed on dispose. */
  readonly container: HTMLElement
  dispose(): Promise<void>
}

const live = new Set<Rendered>()

// Disposes every live render; registered once per module instance on the runner's global `afterEach`, when there is one.
const cleanup = async (): Promise<void> => {
  const failed = (await Promise.allSettled([...live].map((r) => r.dispose()))).find((r) => r.status === 'rejected')
  if (failed) throw failed.reason
}

const runnerAfterEach = (globalThis as { afterEach?: (fn: () => Promise<void>) => void }).afterEach
if (typeof runnerAfterEach === 'function') runnerAfterEach(cleanup)

/**
 * Mounts (or, with `hydrate`, hydrates) `app` into a fresh container attached to `document.body`.
 */
export const render = async <E, A, LE = never>(
  app: Effect.Effect<Node, E, A>,
  options: RenderOptions<A, LE>,
): Promise<Rendered> => {
  const container = document.body.appendChild(document.createElement('div'))
  if (options.hydrate !== undefined) container.innerHTML = options.hydrate
  const opts = { layer: options.layer, container, store: options.store, onError: options.onError } as MountOptions
  let mounted!: Mounted
  try {
    mounted = await (options.hydrate === undefined ? mount : hydrateMount)(app, opts)
  } catch (error) {
    container.remove()
    throw error
  }
  let disposed = false
  const rendered: Rendered = {
    container,
    dispose: async () => {
      if (disposed) return
      disposed = true
      try {
        await mounted.dispose()
      } finally {
        container.remove()
        live.delete(rendered)
      }
    },
  }
  live.add(rendered)
  return rendered
}
