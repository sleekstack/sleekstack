import { Context } from 'effect'

/**
 * State outside the atom store that a server render hands to the client (a query cache, say). A layer provides it;
 * `renderToString` writes what `dehydrate` returns into the hydration payload, and `hydrateMount`
 * calls `hydrate` with the sent state before the app's first run.
 */
export interface StateTransfer {
  /** The state to send, or `undefined` for none. */
  dehydrate(): unknown
  /** Seeds the client from the state `dehydrate` returned. Throws when the state is malformed (reported as `HydratePayloadInvalid`). */
  hydrate(state: unknown): void
}
/** Service that carries state from the server render to the client: `dehydrate` on the server, `hydrate` on the client. */
export class Transfer extends Context.Service<Transfer, StateTransfer>()('@sleekstack/ui/Transfer') {}
