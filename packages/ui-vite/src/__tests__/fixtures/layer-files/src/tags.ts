import { Context } from 'effect'

export class Config extends Context.Service<Config, { readonly greeting: string }>()('Config') {}
export class Db extends Context.Service<Db, { readonly greeting: string }>()('Db') {}
export class Greeter extends Context.Service<Greeter, { readonly greet: (name: string) => string }>()('Greeter') {}
