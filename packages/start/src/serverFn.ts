import type { NotFound, Redirect } from '@sleekstack/router'
import { Effect, type Schema } from 'effect'
import type { ServerServiceEntry } from './service'

export type AnySchema = Schema.Schema<any, any, never>

/** The declared error's type: `never` when the method declares none. */
export type ErrorOf<Err> = Err extends AnySchema ? Schema.Schema.Type<Err> : never

/** One Server Service method on the wire: its id `<Tag id>.<method>`, its Schemas and its call. */
export interface ServerFn<
  Id extends string = string,
  In extends AnySchema = AnySchema,
  Out extends AnySchema = AnySchema,
  Err extends AnySchema | undefined = AnySchema | undefined,
  R = any,
> {
  (input: Schema.Schema.Type<In>): Effect.Effect<Schema.Schema.Type<Out>, ErrorOf<Err> | Redirect | NotFound, R>
  readonly id: Id
  readonly input: In
  readonly success: Out
  readonly error: Err
}

const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/

/** Each Server Service method by id, calling the Tag from the Request Scope. Throws on a malformed or repeated id. */
export const registry = (entries: ReadonlyArray<ServerServiceEntry>): ReadonlyMap<string, ServerFn> => {
  const byId = new Map<string, ServerFn>()
  for (const { tag, methods } of entries)
    for (const [name, schemas] of Object.entries(methods)) {
      // Each part must be a valid id on its own: `.bad` after `Demo.` would pass as the joined `Demo..bad`.
      for (const part of [tag.key, name])
        if (!ID.test(part)) throw new Error(`sleekstack: invalid Server Service id part "${part}".`)
      const id = `${tag.key}.${name}`
      if (byId.has(id)) throw new Error(`sleekstack: two Server Service methods with the id "${id}".`)
      byId.set(
        id,
        Object.assign((input: unknown) => Effect.flatMap(tag, (service) => service[name](input)), {
          id,
          input: schemas.input,
          success: schemas.success,
          error: schemas.error,
        }),
      )
    }
  return byId
}
