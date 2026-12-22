import { CollectionController, defineActionSet, DetailController } from '@sleekstack/start'
import { Effect } from 'effect'
import { Missing } from './schemas'
import { Audit, Users } from './services'

type Row = { readonly id: number; readonly body: string }

export const notes = defineActionSet({
  name: ['note', 'notes'],
  serializer: (row: Row) => ({ id: row.id, text: row.body }),
  record: ({ params }: { readonly params: { readonly id: number } }) =>
    Users.use((users) =>
      params.id
        ? Effect.succeed({ id: params.id, body: users.name(params.id) })
        : Effect.fail(new Missing({ secret: '' })),
    ),
  /** Every note on `page`. */
  list: ({ query }: { readonly query: { readonly page: number } }) => Effect.succeed([{ id: query.page, body: 'b' }]),
  /** Adds a note: 201. */
  create: ({ body }: { readonly body: { readonly body: string } }) => Effect.succeed({ id: 1, body: body.body }),
  /** One note. */
  retrieve: ({ record }: { readonly record: Row }) => Effect.succeed(record),
  destroy: (_: { readonly record: Row }) => Audit.use(() => Effect.void), // @error MissingDependency
})

const tagDefinition = {
  name: ['tag', 'tags'],
  serializer: (tag: string) => tag,
  /** Every tag. */
  list: () => Effect.succeed(['a']),
  record: ({ params }: { readonly params: { readonly id: number } }) => Effect.succeed(String(params.id)),
  /** One tag by ID. */
  retrieve: ({ record }: { readonly record: string }) => Effect.succeed(record),
} as const
export const TagsCollection = CollectionController(tagDefinition)
export const TagsDetail = DetailController(tagDefinition)
