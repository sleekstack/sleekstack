import { Context } from 'effect'

export class Db extends Context.Service<Db, { readonly query: () => string }>()('Db') {}
export class Clock extends Context.Service<Clock, { readonly now: () => number }>()('Clock') {}
/** Stands in for the generated `Notes` Tag of `virtual:sleek/rpc`. */
export class Notes extends Context.Service<Notes, object>()('Notes') {}
