import { absoluteUrl, robots } from '@sleekstack/start'

/** Crawlers may read everything but a viewer's own pages, and find the articles in the sitemap. */
export function* GET() {
  const sitemap = yield* absoluteUrl('/sitemap.xml')
  return robots({ rules: { allow: '/', disallow: ['/settings', '/editor', '/feed', '/notifications'] }, sitemap })
}
