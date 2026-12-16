import type { Effect } from 'effect'

// The server directory's Directory Defaults: no ServerFileShape.
export const wrap = <A, E, R>(next: Effect.Effect<A, E, R>) => next
