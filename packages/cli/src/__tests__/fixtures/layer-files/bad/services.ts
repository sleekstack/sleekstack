import { Context } from 'effect'

export class Config extends Context.Service<Config, { readonly url: string }>()('Config') {}
export class Db extends Context.Service<Db, { readonly url: string }>()('Db') {}
