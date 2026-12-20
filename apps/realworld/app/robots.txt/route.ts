import { absoluteUrl, Controller, type Gen, robots } from '@sleekstack/start'

export default class extends Controller() {
  /** Crawlers may read everything but a viewer's own pages, and find the articles in the sitemap. */
  *GET(): Gen<Response> {
    const sitemap = yield* absoluteUrl('/sitemap.xml')
    return robots({ rules: { allow: '/', disallow: ['/settings', '/editor', '/feed', '/notifications'] }, sitemap })
  }
}
