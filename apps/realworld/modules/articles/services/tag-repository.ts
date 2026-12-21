import { Repository } from '@sleekstack/model/server'
import { TagModel, models, type Tables } from '../../shared/models'

/** The tags' Repository: `createMany` with `onConflict: 'ignore'` stores new names, and `filter` by `in` reads their ids. */
export class TagRepository extends Repository<TagRepository, Tables>()(TagModel, undefined, { models }) {}
