import type { Context } from 'effect'
import { Schema, SchemaTransformation } from 'effect'

type AnySchema = Schema.Codec<any, any, never>

/** One method's Schemas, as the generated registry writes them. */
export interface ServerServiceMethodSchemas {
  readonly input: AnySchema
  readonly success: AnySchema
  readonly error?: AnySchema | undefined
}

/** A registry entry: the Tag and one set of Schemas per method, given to `start({ services })`. */
export interface ServerServiceEntry<Id = any, Service = any> {
  readonly tag: Context.Service<Id, Service>
  readonly methods: { readonly [K in keyof Service]: ServerServiceMethodSchemas }
}

/** The registry entry of each Tag class in `Tags`, typed with that Tag's own methods (what the generated registry holds). */
export type ServerServiceEntryOf<Tags> =
  Tags extends Context.Service<infer Id, infer Service> ? ServerServiceEntry<Id, Service> : never

/**
 * A Schema for a `Data.TaggedError` subclass: on the wire `_tag` plus `fields`, decoded back into the class. `Schema.is`
 * is an instance check, so a plain object with the same `_tag` is not the error.
 */
export const taggedError = <A extends { readonly _tag: string }, Fields extends Schema.Struct.Fields>(
  Class: new (args: any) => A,
  fields: Fields,
): Schema.Codec<
  A,
  Schema.Struct.Encoded<Fields> & { readonly _tag: string },
  Schema.Struct.DecodingServices<Fields>
> => {
  // `Data.TaggedError(tag)` names its prototype after the tag.
  const tag: string = Class.prototype.name
  return Schema.Struct({ _tag: Schema.Literal(tag), ...fields }).pipe(
    Schema.decodeTo(
      Schema.instanceOf(Class),
      SchemaTransformation.transform({
        decode: (args: object) => new Class(Object.fromEntries(Object.entries(args).filter(([key]) => key !== '_tag'))),
        encode: (error: A) => ({ ...error }) as never,
      }) as never,
    ),
  ) as never
}
