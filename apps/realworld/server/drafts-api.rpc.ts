import { CheckedUpload, type RpcWrap } from '@sleekstack/start'
import type { Storage } from '@sleekstack/storage'
import { Effect, type Schema } from 'effect'
import { ValidationError, type Forbidden, type NotFound, type Unauthorized } from '../errors'
import type { ArticleDraft, DraftConflict, DraftRef, EditorState } from '../modules/articles'
import type { Viewer } from '../modules/identity'
import { savedDraft, saveDraft } from '../modules/articles/services/drafts'
import type { Db } from '../modules/shared/services/db'
import { asViewer } from '../modules/identity/services/session'

export const wrap: RpcWrap = asViewer

type Failure = Unauthorized | Forbidden | NotFound | DraftConflict
type State = Schema.Schema.Type<typeof EditorState>

export const get = (input: { readonly target: string }): Effect.Effect<State, Failure, Db | Viewer> =>
  savedDraft(input.target)

export const save = (input: {
  readonly target: string
  readonly articleId?: string
  readonly revision?: string
  readonly draft: Schema.Schema.Type<typeof ArticleDraft>
}): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> =>
  saveDraft({ target: input.target, articleId: input.articleId ?? '', revision: input.revision ?? '' }, input.draft)

export const keepCover = (
  input: Schema.Schema.Type<typeof DraftRef>,
): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> => saveDraft(input, undefined, 'keep')

export const removeCover = (
  input: Schema.Schema.Type<typeof DraftRef>,
): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> => saveDraft(input, undefined, 'remove')

export const discard = (
  input: Schema.Schema.Type<typeof DraftRef>,
): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> => saveDraft(input, undefined, 'discard')

export const replaceCover = (
  input: Schema.Schema.Type<typeof DraftRef>,
): Effect.Effect<State, Failure | ValidationError, Db | Viewer | Storage> =>
  Effect.gen(function* () {
    const file = yield* CheckedUpload
    if (!file) return yield* new ValidationError({ errors: { cover: ['is required'] } })
    return yield* saveDraft(input, undefined, file)
  })
