import type { AtomStore } from '@sleekstack/core'
import { Store } from '@sleekstack/ui'
import { Effect } from 'effect'
import type { Comment } from '../domain/model'
import { CommentRecord, commentWire } from '../domain/record'

/** Per Store, the comment lists already pushed. */
const entered = new WeakMap<AtomStore, WeakSet<object>>()

// Loaders and services decode a comment with the same Schema, so a `ParseError` here is a defect.
/** Pushes `comment`, a loaded or posted one, into the map. */
export const pushComment = (comment: Comment) => Effect.orDie(CommentRecord.push(commentWire(comment)))

/** Pushes `loaded`, a page's comments, the first time the Store sees that list: a re-render never undoes a delete's evict. */
export const enterComments = (loaded: ReadonlyArray<Comment>) =>
  Effect.flatMap(Store, (store) => {
    let seen = entered.get(store)
    if (!seen) entered.set(store, (seen = new WeakSet()))
    if (seen.has(loaded)) return Effect.void
    seen.add(loaded)
    return Effect.forEach(loaded, pushComment, { discard: true })
  })
