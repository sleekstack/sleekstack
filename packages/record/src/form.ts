import type { Atom, Result } from '@sleekstack/core'
import { type BoundAction, type Store, useAction, useAtomValue, useFormStatus } from '@sleekstack/ui'
import { Effect, type Schema } from 'effect'
import { type Draft, useDraft } from './draft.js'
import type { DraftSpec } from './draft-spec.js'

// One spec per Schema: `useDraft` compares a spec's functions by identity, and a new spec would re-seed the Draft.
const specs = new WeakMap<object, DraftSpec<any, any, any>>()
const specOf = <D>(schema: Schema.Codec<D, D>): DraftSpec<D, D, D> => {
  let spec = specs.get(schema)
  if (!spec) specs.set(schema, (spec = { schema: () => schema, create: (src) => src, toDto: (d) => Effect.succeed(d) }))
  return spec
}

/** What `useForm` gives a form. */
export interface Form<D, A, E, R> {
  readonly draft: Draft<D, D>
  /** The form's `action`. */
  readonly submit: BoundAction<R | Store>
  /** A Draft that fails `schema` fails with its `SchemaError` before `send` runs. */
  readonly result: Atom.Atom<Result.Result<A, E | Schema.SchemaError>>
  readonly outcome: Result.Result<A, E | Schema.SchemaError>
  readonly pending: boolean
}

/**
 * A form whose Draft holds `schema`'s value, starting at `initial`, and is sent as it is to `send`; the server
 * validates. `submit` is the form's `action`, `result` and `outcome` its answer, and `pending` is true while it runs.
 */
export const useForm = <D, A, E, R>(
  schema: Schema.Codec<D, D>,
  initial: D,
  send: (value: D) => Effect.Effect<A, E, R>,
): Effect.Effect<Form<D, A, E, R>, never, Store> =>
  Effect.gen(function* () {
    const draft = yield* useDraft(specOf(schema), initial)
    const [result, submit] = yield* useAction(() => Effect.flatMap(draft.toDto(), send))
    const { pending } = yield* useFormStatus(result)
    const outcome = yield* useAtomValue(result)
    return { draft, result, submit, pending, outcome }
  })
