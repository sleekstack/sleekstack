import { Context } from 'effect'

export class Clock extends Context.Service<Clock, { readonly now: () => number }>()('Clock') {}
