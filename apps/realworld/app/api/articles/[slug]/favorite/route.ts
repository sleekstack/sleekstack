import { ArticleActions } from '../../../../../modules/articles/services/article-actions'

/** `/api/articles/:slug/favorite`: favoriting, an action of the articles' Action Set. */
export default class extends ArticleActions.route({ POST: 'favorite', DELETE: 'unfavorite' }) {}
