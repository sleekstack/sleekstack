import { Effect } from 'effect'
import { type Comment, CommentRecord } from '../domain/record'

/** Pushes `comment`, a loaded or posted one, into the map. */
export const pushComment = (comment: Comment) => Effect.orDie(CommentRecord.push(comment))

/** Pushes `loaded`, a page's comments, once per Store: a re-render never undoes a delete's evict. */
export const enterComments = (loaded: ReadonlyArray<Comment>) => CommentRecord.enter(loaded, loaded)

/** Evicts every Comment record in the Store. */
export const evictComments = CommentRecord.evictAll()
