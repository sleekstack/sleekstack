import { Request } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'
import { Effect } from 'effect'
import { coverKey } from '../../../modules/articles/services/drafts'
import { Db } from '../../../modules/shared/services/db'

export const GET = (input: { readonly params: { readonly id: string } }) =>
  Effect.gen(function* () {
    const sql = yield* Db
    const key = coverKey(input.params.id)
    const current = () =>
      sql`SELECT 1 FROM articles WHERE cover_key = ${key}`.pipe(
        Effect.orDie,
        Effect.map((rows) => rows.length > 0),
      )
    const missing = () => new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
    if (!(yield* current())) return missing()
    const response = yield* (yield* Storage).serve(yield* Request, key)
    // Publication can change while Storage waits for the encoder.
    if (!(yield* current())) return missing()
    response.headers.set('cache-control', 'no-store')
    return response
  })
