import { Request } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'
import { Effect } from 'effect'

/** An uploaded file, sandboxed and cached for good (a key is never reused), else 404. */
export const GET = (input: { readonly params: { readonly key: string } }) =>
  Effect.gen(function* () {
    const request = yield* Request
    const key = input.params.key
    if (
      !/^avatars\/[1-9]\d*-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(png|jpg|gif|webp)$/.test(key) ||
      new URL(request.url).pathname !== `/uploads/${key}`
    )
      return new Response(null, { status: 404 })
    return yield* (yield* Storage).serve(request, key)
  })
