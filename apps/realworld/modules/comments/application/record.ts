import type { AtomStore } from '@sleekstack/core'
import { Store } from '@sleekstack/ui'
import { Effect } from 'effect'
import type { Comment } from '../domain/model'
import { CommentRecord, commentWire } from '../domain/record'

/** Per Store: the comment lists already pushed, and every id pushed (the model evicts one id at a time). */
interface Pushed {
  readonly lists: WeakSet<object>
  readonly ids: Set<string>
}
const pushes = new WeakMap<AtomStore, Pushed>()
const pushedIn = (store: AtomStore) => {
  let pushed = pushes.get(store)
  if (!pushed) pushes.set(store, (pushed = { lists: new WeakSet(), ids: new Set() }))
  return pushed
}

// Loaders and services decode a comment with the same Schema, so a `SchemaError` here is a defect.
/** Pushes `comment`, a loaded or posted one, into the map. */
export const pushComment = (comment: Comment) =>
  Effect.flatMap(Store, (store) => {
    pushedIn(store).ids.add(String(comment.id))
    return Effect.orDie(CommentRecord.push(commentWire(comment)))
  })

/** Pushes `loaded`, a page's comments, the first time the Store sees that list: a re-render never undoes a delete's evict. */
export const enterComments = (loaded: ReadonlyArray<Comment>) =>
  Effect.flatMap(Store, (store) => {
    const { lists } = pushedIn(store)
    if (lists.has(loaded)) return Effect.void
    lists.add(loaded)
    return Effect.forEach(loaded, pushComment, { discard: true })
  })

/** Evicts every Comment record pushed into the Store. Comments keep no write ticks: nothing else to forget. */
export const evictComments = Effect.flatMap(Store, (store) => {
  const { ids } = pushedIn(store)
  const evicted = [...ids]
  ids.clear()
  return Effect.forEach(evicted, (id) => CommentRecord.evict(id), { discard: true })
})
