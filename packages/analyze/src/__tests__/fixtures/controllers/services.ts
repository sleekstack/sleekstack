import { Context } from 'effect'

export class Users extends Context.Service<Users, { readonly name: (id: number) => string }>()('Users') {}
export class Viewer extends Context.Service<Viewer, { readonly id: string }>()('Viewer') {}
export class Audit extends Context.Service<Audit, { readonly log: (line: string) => void }>()('Audit') {}
export class Clock extends Context.Service<Clock, { readonly now: () => number }>()('Clock') {}
