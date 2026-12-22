import { Repository } from '@sleekstack/model/server'
import { FavoriteModel, models, type Tables } from '../../shared/models'

/** The favorites' Repository: `create` with `onConflict: 'ignore'` favorites an article once, and `delete` unfavorites it. */
export class FavoriteRepository extends Repository<FavoriteRepository, Tables>()(FavoriteModel, undefined, {
  models,
}) {}
