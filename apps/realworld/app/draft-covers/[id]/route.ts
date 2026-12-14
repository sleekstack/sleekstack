import { Request } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'
import { Effect, Option } from 'effect'
import { coverKey } from '../../../modules/articles/services/drafts'
import { Viewer } from '../../../modules/identity'
import { asViewer } from '../../../modules/identity/services/session'
import { Db } from '../../../modules/shared/services/db'

export const GET = (input: { readonly params: { readonly id: string } }) =>
  asViewer(
    Effect.gen(function* () {
      const viewer = yield* Viewer
      const sql = yield* Db
      const key = coverKey(input.params.id)
      const [current] = Option.isNone(viewer)
        ? []
        : yield* sql`
      SELECT 1 FROM drafts d LEFT JOIN articles a ON a.id = d.article_id
      WHERE d.author_id = ${viewer.value.id} AND d.cover_key = ${key}
        AND ((d.target = '' AND d.article_id IS NULL) OR (a.author_id = d.author_id AND a.slug = d.target))`.pipe(
            Effect.orDie,
          )
      const response = current
        ? yield* (yield* Storage).serve(yield* Request, key)
        : new Response(null, { status: 404 })
      response.headers.set('cache-control', 'private, no-store')
      return response
    }),
  )
