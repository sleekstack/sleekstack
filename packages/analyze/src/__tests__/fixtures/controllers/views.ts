import { CollectionView, viewSet } from '@sleekstack/start'
import { Effect } from 'effect'
import { Missing } from './schemas'
import { Audit, Users } from './services'

type Row = { readonly id: number; readonly body: string }

/** A ViewSet over notes: its hooks' JSDoc are the summaries, their types the Controller Methods. */
export const notes = viewSet({
  name: ['note', 'notes'],
  serialize: (row: Row) => ({ id: row.id, text: row.body }),
  object: ({ params }: { readonly params: { readonly id: number } }) =>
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
  retrieve: ({ object }: { readonly object: Row }) => Effect.succeed(object),
  destroy: (_: { readonly object: Row }) => Audit.use(() => Effect.void), // @error MissingDependency
})

const tagDefinition = {
  name: ['tag', 'tags'],
  serialize: (tag: string) => tag,
  /** Every tag. */
  list: () => Effect.succeed(['a']),
} as const
export const TagsView = CollectionView(tagDefinition)
