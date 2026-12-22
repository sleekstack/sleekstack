// The comments module's public API: what other modules may import.
export { enterComments, pushComment } from './application/record'
export { CommentAdded } from './domain/events'
export { Comment, CommentRecord, CommentSerializer, NewComment, validateNewComment } from './domain/record'
