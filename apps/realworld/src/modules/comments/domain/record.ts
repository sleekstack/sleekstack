import { defineRecord, type RecordAdapter } from '@sleekstack/model'
import { Context, Schema } from 'effect'
import { Comment } from './model'

const fields = { ...Comment.fields, id: Schema.String }
type CommentWire = Schema.Struct.Encoded<typeof fields>

/** The Comment record's wire form of `comment`: its id is the number as a string. */
export const commentWire = (comment: Comment): CommentWire => ({ ...comment, id: String(comment.id) })

/** The Comment record's Record Adapter: every call is a defect, so no typed failure ever comes from it. */
export class CommentAdapter extends Context.Tag('realworld/comments/CommentAdapter')<
  CommentAdapter,
  // `never` is the truth, but `defineRecord` takes only an adapter whose errors accept `any` (the Tag is invariant).
  RecordAdapter<CommentWire, unknown, unknown>
>() {}

/** A comment in the Identity Map, keyed by its id as a string; filled by `push` only, as no call reads one comment. */
export const CommentRecord = defineRecord('comment', { fields, adapter: CommentAdapter })
