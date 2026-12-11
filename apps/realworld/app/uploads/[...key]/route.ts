import { Request } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'
import { Effect } from 'effect'

/** An uploaded file, sandboxed and cached for good (a key is never reused), else 404. */
export const GET = (input: { readonly params: { readonly key: string } }) =>
  Effect.flatMap(Storage, (storage) => Effect.flatMap(Request, (request) => storage.serve(request, input.params.key)))
