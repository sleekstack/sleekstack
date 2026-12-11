import { Context, type Fiber } from 'effect'
import type { Node } from './node'

/** A streaming render's registry of `Pending` contents sent after the shell; `renderToStream` provides it. */
export interface StreamRegistry {
  /** Reserves the next boundary id under the boundary this content runs in. */
  reserve(): number
  /** The content fiber of boundary `id`. */
  set(id: number, fiber: Fiber.RuntimeFiber<Node, unknown>): void
  /** The registry a boundary's content runs with, so its own boundaries wait for it to be sent. */
  under(id: number): StreamRegistry
}

export class Streaming extends Context.Tag('@sleekstack/ui/Streaming')<Streaming, StreamRegistry>() {}

/** The id of a streamed boundary's fallback node: the serializer writes it between `sleek-p` markers. */
export const streamedOf = new WeakMap<Node, number>()
