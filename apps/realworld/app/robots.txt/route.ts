import { absoluteUrl, robots } from '@sleekstack/start'
import { Effect } from 'effect'

/** Crawlers may read everything but a viewer's own pages, and find the articles in the sitemap. */
export const GET = () =>
  Effect.map(absoluteUrl('/sitemap.xml'), (sitemap) =>
    robots({ rules: { allow: '/', disallow: ['/settings', '/editor', '/feed', '/notifications'] }, sitemap }),
  )
