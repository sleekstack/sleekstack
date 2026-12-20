import { CheckedUpload, type RpcOptions, type Gen } from '@sleekstack/start'
import { ValidationError, type Forbidden, type NotFound, type Unauthorized } from '../errors'
import type { ArticleDraft, DraftConflict, DraftRef, EditorState } from '../modules/articles'
import type { Viewer } from '../modules/identity'
import type { Storage } from '@sleekstack/storage'
import { readCover } from '../modules/articles/services/covers'
import { Drafts } from '../modules/articles/services/drafts'

/** A replacement cover arrives as a multipart form. */
export const options: RpcOptions = { replaceCover: { multipart: { field: 'cover', read: readCover } } }

type Failure = Unauthorized | Forbidden | NotFound | DraftConflict
type State = typeof EditorState.Type

export function* get(input: { readonly target: string }): Gen<State, Failure, Drafts | Viewer> {
  return yield* (yield* Drafts).saved(input.target)
}

export function* save(input: {
  readonly target: string
  readonly articleId?: string
  readonly revision?: string
  readonly draft: typeof ArticleDraft.Type
}): Gen<State, Failure | ValidationError, Drafts | Viewer | Storage> {
  const ref = { target: input.target, articleId: input.articleId ?? '', revision: input.revision ?? '' }
  return yield* (yield* Drafts).save(ref, input.draft)
}

export function* keepCover(
  input: typeof DraftRef.Type,
): Gen<State, Failure | ValidationError, Drafts | Viewer | Storage> {
  return yield* (yield* Drafts).save(input, undefined, 'keep')
}

export function* removeCover(
  input: typeof DraftRef.Type,
): Gen<State, Failure | ValidationError, Drafts | Viewer | Storage> {
  return yield* (yield* Drafts).save(input, undefined, 'remove')
}

export function* discard(
  input: typeof DraftRef.Type,
): Gen<State, Failure | ValidationError, Drafts | Viewer | Storage> {
  return yield* (yield* Drafts).save(input, undefined, 'discard')
}

export function* replaceCover(
  input: typeof DraftRef.Type,
): Gen<State, Failure | ValidationError, Drafts | Viewer | Storage> {
  const file = yield* CheckedUpload
  if (!file) return yield* new ValidationError({ errors: { cover: ['is required'] } })
  return yield* (yield* Drafts).save(input, undefined, file)
}
