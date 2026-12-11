import { describe, expect, it } from 'vitest'
import { manifest, robots, sitemap, sitemapIndex } from '../index'

describe('site files', () => {
  it('sitemap writes each URL escaped, with the details given', async () => {
    const res = sitemap([
      { url: 'https://x.test/?a=1&b=<2>' },
      { url: 'https://x.test/a', lastModified: '2026-01-02T03:04:05Z', changeFrequency: 'daily', priority: 0.8 },
    ])
    expect([res.headers.get('content-type'), await res.text()]).toEqual([
      'application/xml; charset=utf-8',
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        '<url><loc>https://x.test/?a=1&amp;b=&lt;2&gt;</loc></url>\n' +
        '<url><loc>https://x.test/a</loc><lastmod>2026-01-02T03:04:05.000Z</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>\n' +
        '</urlset>\n',
    ])
  })

  it('sitemapIndex lists each sitemap file escaped, with when it last changed', async () => {
    const res = sitemapIndex([
      { url: 'https://x.test/sitemap/0.xml?a=1&b=2' },
      { url: 'https://x.test/sitemap/1.xml', lastModified: '2026-01-02T03:04:05Z' },
    ])
    expect([res.headers.get('content-type'), await res.text()]).toEqual([
      'application/xml; charset=utf-8',
      '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        '<sitemap><loc>https://x.test/sitemap/0.xml?a=1&amp;b=2</loc></sitemap>\n' +
        '<sitemap><loc>https://x.test/sitemap/1.xml</loc><lastmod>2026-01-02T03:04:05.000Z</lastmod></sitemap>\n' +
        '</sitemapindex>\n',
    ])
  })

  it('robots writes each group (every crawler by default) and the sitemaps; a line break cannot add a rule', async () => {
    const res = robots({
      rules: [{ disallow: ['/settings', '/x\nAllow: /secret'] }, { userAgent: 'Bot', allow: '/' }],
      sitemap: 'https://x.test/sitemap.xml',
    })
    expect([res.headers.get('content-type'), await res.text()]).toEqual([
      'text/plain; charset=utf-8',
      'User-agent: *\nDisallow: /settings\nDisallow: /xAllow: /secret\n\nUser-agent: Bot\nAllow: /\n\nSitemap: https://x.test/sitemap.xml\n',
    ])
  })

  it('manifest is the members as JSON', async () => {
    const res = manifest({ name: 'Conduit', start_url: '/' })
    expect([res.headers.get('content-type'), await res.json()]).toEqual([
      'application/manifest+json',
      { name: 'Conduit', start_url: '/' },
    ])
  })
})
