import { accessors, CollectionView } from '@sleekstack/start'
import { Articles } from '../../../modules/articles/services/articles'

/** `/api/tags`. */
export default class extends CollectionView({
  name: ['tag', 'tags'],
  serialize: (tag: string) => tag,
  /** Every tag in use, by name. */
  list: () => accessors(Articles).tags(),
}) {}
