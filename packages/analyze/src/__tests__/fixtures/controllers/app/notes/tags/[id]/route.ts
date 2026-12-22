import { DetailController } from '@sleekstack/start'
import { Missing } from '../../../../schemas'
import { Audit, Users, Viewer } from '../../../../services'

export default class extends DetailController({
  name: ['tag', 'tags'],
  serializer: (tag: string) => tag,
  dependencies: {
    users: Users,
    viewer: Viewer, // @error MissingDependency
  },
}) {
  /** One tag by ID. */
  *retrieve({ params }: { readonly params: { readonly id: number } }) {
    if (params.id === 0) return yield* new Missing({ secret: 'missing tag' })
    return this.users.name(params.id)
  }

  *destroy({ params }: { readonly params: { readonly id: number } }) { // @error MissingDependency
    const audit = yield* Audit
    audit.log(this.users.name(params.id))
  }
}
