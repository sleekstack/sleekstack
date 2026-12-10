import { favoritedArticles, profile } from '../../../../modules/shared/loaders'

export { FavoritesPage as default } from '../../_profile'

export const loaders = [profile, favoritedArticles.first]
