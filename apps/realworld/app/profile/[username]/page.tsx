import { authoredArticles, profile } from '../../../src/shared/loaders'

export { ProfilePage as default } from '../_profile'

export const loaders = [profile, authoredArticles.first]
