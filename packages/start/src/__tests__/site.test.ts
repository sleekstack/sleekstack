import { describe, expect, it } from 'vitest'
import { atomFeed, manifest, robots, sitemap, sitemapIndex } from '../index'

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

  it('atomFeed escapes text, dates each entry, and takes its updated from the newest entry', async () => {
    const res = atomFeed({
      url: 'https://x.test/feed.xml',
      title: 'Tom & Jerry',
      page: 'https://x.test/',
      entries: [
        { url: 'https://x.test/a?b=1&c=2', title: '<One>', updated: '2024-01-02T00:00:00Z', author: 'ann' },
        { url: 'https://x.test/b', title: 'Two', updated: new Date('2024-01-01T00:00:00Z'), summary: 'S' },
      ],
    })
    const text = await res.text()
    expect(res.headers.get('content-type')).toBe('application/atom+xml; charset=utf-8')
    expect(text).toContain('<title>Tom &amp; Jerry</title><updated>2024-01-02T00:00:00.000Z</updated>')
    expect(text).toContain('<entry><id>https://x.test/a?b=1&amp;c=2</id><title>&lt;One&gt;</title>')
    expect(text).toContain('<author><name>ann</name></author>')
    expect(text).toContain('<summary>S</summary>')
    expect(await atomFeed({ url: 'https://x.test/f', title: 'Empty', entries: [] }).text()).toContain(
      '<updated>1970-01-01T00:00:00.000Z</updated>',
    )
  })
})
