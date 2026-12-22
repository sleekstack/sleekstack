import { authoredArticles, profile } from '../../../modules/shared/loaders'

export { ProfilePage as default } from '../_profile'

export const loaders = [profile, authoredArticles.first]
