import { defineRecord, defineSerializer } from '@sleekstack/record'
import { requiredText, validateFields } from '../../../errors'
import { Profile } from '../../identity'
import { CommentModel } from '../../shared/models'

/** A comment row's public columns, and its author, which a row joins in. */
export const CommentSerializer = defineSerializer(CommentModel, {
  fields: ['id', 'createdAt', 'updatedAt', 'body'],
  extra: { author: Profile },
})

export const CommentRecord = defineRecord('comment', {
  id: 'id',
  fields: CommentSerializer.fields,
  writable: ['body'],
  create: { body: requiredText },
})

/** A comment as the viewer sees it: `author.following` is false for an anonymous viewer. */
export const Comment = CommentRecord.schema
export type Comment = typeof Comment.Type

// Let the service report blank text as a field error, including for a form submitted without scripts.
export const NewComment = CommentRecord.draftSchema
export type NewComment = typeof NewComment.Type
export const validateNewComment = validateFields(CommentRecord.createSchema)
