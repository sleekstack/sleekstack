import { CheckedUpload, type RpcOptions } from '@sleekstack/start'
import type { Storage } from '@sleekstack/storage'
import { Effect } from 'effect'
import { ValidationError, type Forbidden, type NotFound, type Unauthorized } from '../errors'
import type { ArticleDraft, DraftConflict, DraftRef, EditorState } from '../modules/articles'
import type { Viewer } from '../modules/identity'
import { readCover, savedDraft, saveDraft } from '../modules/articles/services/drafts'
import type { Db } from '../modules/shared/services/db'

/** A replacement cover arrives as a multipart form. */
export const options: RpcOptions = { replaceCover: { multipart: { field: 'cover', read: readCover } } }

type Failure = Unauthorized | Forbidden | NotFound | DraftConflict
type State = typeof EditorState.Type

export const get = (input: { readonly target: string }): Effect.Effect<State, Failure, Db | Viewer> =>
  savedDraft(input.target)

export const save = (input: {
  readonly target: string
  readonly articleId?: string
  readonly revision?: string
  readonly draft: typeof ArticleDraft.Type
}): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> =>
  saveDraft({ target: input.target, articleId: input.articleId ?? '', revision: input.revision ?? '' }, input.draft)

export const keepCover = (
  input: typeof DraftRef.Type,
): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> => saveDraft(input, undefined, 'keep')

export const removeCover = (
  input: typeof DraftRef.Type,
): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> => saveDraft(input, undefined, 'remove')

export const discard = (
  input: typeof DraftRef.Type,
): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> => saveDraft(input, undefined, 'discard')

export const replaceCover = (
  input: typeof DraftRef.Type,
): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> =>
  Effect.gen(function* () {
    const file = yield* CheckedUpload
    if (!file) return yield* new ValidationError({ errors: { cover: ['is required'] } })
    return yield* saveDraft(input, undefined, file)
  })
