import { ActionSet } from '@sleekstack/start'
import { Missing } from './schemas'
import { Users } from './services'

export class Labels extends ActionSet({
  name: ['label', 'labels'],
  serializer: (label: string) => label,
}) {
  /** Labels on `page`. */
  *list({ query }: { readonly query: { readonly page: number } }) {
    const users = yield* Users
    return [users.name(query.page)]
  }

  /** One label. */
  *retrieve({ params }: { readonly params: { readonly id: number } }) {
    if (!params.id) return yield* new Missing({ secret: 'missing label' })
    return String(params.id)
  }
}

