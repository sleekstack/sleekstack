import { Controller, type Gen, Request } from '@sleekstack/start'
import type { Storage } from '@sleekstack/storage'
import { Covers } from '../../../modules/articles/services/covers'

export default class extends Controller({ covers: Covers, request: Request }) {
  *GET(input: { readonly params: { readonly id: string } }): Gen<Response, never, Storage> {
    return yield* this.covers.serve(this.request, input.params.id, 'published')
  }
}
