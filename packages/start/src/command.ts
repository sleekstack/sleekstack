import type { Effect } from 'effect'

/**
 * A command an app exports from `server.ts` in `commands`, by name: `sleekstack run <name> [args...]` runs it in the
 * app's runtime, with its Layer Files, and prints what it answers. `sleekstack commands` lists each `summary`.
 */
export interface AppCommand<E = unknown, R = unknown> {
  readonly summary: string
  readonly run: (args: ReadonlyArray<string>) => Effect.Effect<string | void, E, R>
}
