import { defineModel } from '@sleekstack/model'
import { Schema } from 'effect'
import { requiredText, validateFields } from '../../../errors'
import { Profile } from '../../identity'

export const CommentModel = defineModel('comment', {
  id: 'id',
  fields: {
    id: Schema.Number,
    createdAt: Schema.String,
    updatedAt: Schema.String,
    body: Schema.String,
  },
  relations: { author: Profile },
  writable: ['body'],
  create: { body: requiredText },
})

/** A comment as the viewer sees it: `author.following` is false for an anonymous viewer. */
export const Comment = CommentModel.schema
export type Comment = typeof Comment.Type

// Let the service report blank text as a field error, including for a form submitted without scripts.
export const NewComment = CommentModel.draftSchema
export type NewComment = typeof NewComment.Type
export const validateNewComment = validateFields(CommentModel.createSchema)
