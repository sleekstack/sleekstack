import { Context, Fiber } from 'effect'
import type { HeadMark } from './string.js'
import type { Node } from './node.js'

/** A streaming render's registry of `Pending` contents sent after the shell; `renderToStream` provides it. */
export interface StreamRegistry {
  /** Reserves the next boundary id under the boundary this content runs in. */
  reserve(): number
  /** The content fiber of boundary `id`. */
  set(id: number, fiber: Fiber.Fiber<Node, unknown>): void
  /** The registry a boundary's content runs with, so its own boundaries wait for it to be sent. */
  under(id: number): StreamRegistry
}

export class Streaming extends Context.Service<Streaming, StreamRegistry>()('@sleekstack/ui/Streaming') {}

/** The id of a streamed boundary's fallback node: the serializer writes it between `sleek-p` markers. */
export const streamedOf = new WeakMap<Node, number>()

interface Boundary {
  readonly parent: number
  readonly start: HeadMark
  readonly end: HeadMark
  fiber?: Fiber.Fiber<Node, unknown>
}

const anchor = (): HeadMark => ({ depth: 0, tags: [], errors: [] })

export class RenderRegistry extends Map<number, Boundary> {
  readonly identity = crypto.randomUUID()
  private last = 0

  under = (parent: number): StreamRegistry => ({
    reserve: () => {
      const id = ++this.last
      this.set(id, { parent, start: anchor(), end: anchor() })
      return id
    },
    set: (id, fiber) => {
      this.get(id)!.fiber = fiber
    },
    under: this.under,
  })

  interrupt() {
    return Fiber.interruptAll([...this.values()].flatMap((b) => b.fiber ?? []))
  }
}
