import type { RpcWrap } from '@sleekstack/start'
import type { Effect, Schema } from 'effect'
import type { Unauthorized } from '../errors'
import type { ArticleDraft } from '../modules/articles'
import type { Viewer } from '../modules/identity'
import { savedDraft, saveDraft } from '../modules/articles/services/drafts'
import type { Db } from '../modules/shared/services/db'
import { asViewer } from '../modules/identity/services/session'

/**
 * The signed-in viewer's own drafts, one per editor: `target` is the edited article's slug, `''` for a new article.
 * Nobody reads another's; publishing goes through `ArticlesApi`, which drops the draft.
 */
export const wrap: RpcWrap = asViewer

/** The viewer's draft for `target`, or null. */
export const get = (input: {
  readonly target: string
}): Effect.Effect<Schema.Schema.Type<typeof ArticleDraft> | null, Unauthorized, Db | Viewer> => savedDraft(input.target)

/** Keeps the viewer's draft for `target`; no article changes. */
export const save = (input: {
  readonly target: string
  readonly draft: Schema.Schema.Type<typeof ArticleDraft>
}): Effect.Effect<void, Unauthorized, Db | Viewer> => saveDraft(input.target, input.draft)
