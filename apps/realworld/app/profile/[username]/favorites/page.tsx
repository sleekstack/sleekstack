import { favoritedArticles, profile } from '../../../../src/shared/loaders'

export { FavoritesPage as default } from '../../_profile'

export const loaders = [profile, favoritedArticles.first]
