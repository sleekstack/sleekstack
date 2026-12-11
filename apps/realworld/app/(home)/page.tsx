import { popularTags, globalArticles } from '../_home'

export { HomePage as default } from '../_home'

export const loaders = [popularTags, globalArticles.first]

/** Signed-out visitors share one render of the home page, rendered again at most once a minute. */
export const revalidate = 60
