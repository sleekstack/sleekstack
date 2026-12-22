import { Context } from 'effect'

export class Config extends Context.Service<Config, { readonly url: string }>()('Config') {}
export class Db extends Context.Service<Db, { readonly url: string }>()('Db') {}
export class Repo extends Context.Service<Repo, { readonly url: string }>()('Repo') {}
export class Ping extends Context.Service<Ping, object>()('Ping') {}
export class Pong extends Context.Service<Pong, object>()('Pong') {}
export class Clock extends Context.Service<Clock, { readonly now: () => number }>()('Clock') {}
export class Mail extends Context.Service<Mail, object>()('Mail') {}
export class Smtp extends Context.Service<Smtp, object>()('Smtp') {}
/** Two Tag classes with one Context key: at runtime one Context entry. */
export class SameA extends Context.Service<SameA, object>()('Same') {}
export class SameB extends Context.Service<SameB, object>()('Same') {}
