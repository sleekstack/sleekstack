import { HomeShell, popularTags } from '../_home'

// Layout Metadata reaches the document head before the feed starts streaming.
export { feedMetadata as metadata } from '../_home'
export const loaders = [popularTags]
export default HomeShell
