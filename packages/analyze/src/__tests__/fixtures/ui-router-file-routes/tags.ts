import { Context, Data, Layer, Schema } from 'effect'
import { loader } from '@sleekstack/router'

export class Repo extends Context.Service<Repo, string>()('Repo') {}
export class Db extends Context.Service<Db, string>()('Db') {}

export const RepoLive = Layer.succeed(Repo, 'r')
export const DbLive = Layer.succeed(Db, 'd')
export const item = loader('item', Schema.String, Db)
export class Boom extends Data.TaggedError('Boom')<{}> {}
