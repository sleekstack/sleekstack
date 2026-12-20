import { Controller, type Gen, Request } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'

export default class extends Controller({ request: Request, storage: Storage }) {
  /** An uploaded file, sandboxed and cached for good (a key is never reused), else 404. */
  *GET(input: { readonly params: { readonly key: string } }): Gen<Response, never, never> {
    const request = this.request
    const key = input.params.key
    if (
      !/^avatars\/[1-9]\d*-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(png|jpg|gif|webp)$/.test(key) ||
      new URL(request.url).pathname !== `/uploads/${key}`
    )
      return new Response(null, { status: 404 })
    return yield* this.storage.serve(request, key)
  }
}
