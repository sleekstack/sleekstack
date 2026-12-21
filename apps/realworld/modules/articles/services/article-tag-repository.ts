import { Repository } from '@sleekstack/model/server'
import { ArticleTagModel, models, type Tables } from '../../shared/models'

/** The article tags' Repository: the links between articles and their tags. */
export class ArticleTagRepository extends Repository<ArticleTagRepository, Tables>()(ArticleTagModel, undefined, {
  models,
}) {}
