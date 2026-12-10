import type { Effect, Schema } from 'effect'

/**
 * How a Draft (the edited copy of a Model, one save boundary) is seeded, validated and turned into the wire body.
 *
 * - `schema(src)`: validation of the Draft. Its Type and Encoded are both `D`: Draft fields hold what the input holds
 *   (a number input's field is a `string`); validate the string and convert it in `toDto`, never coerce in the schema.
 * - `create(src)`: the seed: the Model's values for an edit form, blanks for a create form.
 * - `toDto(draft, src)`: the wire body, as an Effect. Ambients it needs (ids, the clock) are Services in `R`, failures
 *   are `E`. It receives the draft as the schema decoded it.
 *
 * `schema` and `create` are pure. `src` carries both the seed and any context; `void` when there is neither.
 */
export type DraftSpec<D, Dto, Src = void, E = never, R = never> = {
  schema(src: Src): Schema.Schema<D, D>
  create(src: Src): D
  toDto(draft: D, src: Src): Effect.Effect<Dto, E, R>
}
