/** One page of a sitemap: its absolute URL, and when it last changed. */
export interface SitemapEntry {
  readonly url: string
  readonly lastModified?: string | Date
  readonly changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'
  /** From 0 to 1; the default is 0.5. */
  readonly priority?: number
}

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
}
const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!)

/** A sitemap (`application/xml`) of `entries`, for a Controller at `/sitemap.xml`. */
export const sitemap = (entries: ReadonlyArray<SitemapEntry>): Response => {
  const url = (e: SitemapEntry) => {
    const modified = e.lastModified === undefined ? undefined : new Date(e.lastModified).toISOString()
    return `<url><loc>${xml(e.url)}</loc>${modified ? `<lastmod>${modified}</lastmod>` : ''}${
      e.changeFrequency ? `<changefreq>${e.changeFrequency}</changefreq>` : ''
    }${e.priority === undefined ? '' : `<priority>${e.priority}</priority>`}</url>`
  }
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.map(url).join('\n')}\n</urlset>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8' } },
  )
}

/** One sitemap file of a sitemap index: its absolute URL, and when it last changed. */
export interface SitemapIndexEntry {
  readonly url: string
  readonly lastModified?: string | Date
}

/**
 * A sitemap index (`application/xml`) of `sitemaps`, for a Controller at `/sitemap.xml` when the pages are split over
 * several sitemap files (a file holds at most 50 000 URLs).
 */
export const sitemapIndex = (sitemaps: ReadonlyArray<SitemapIndexEntry>): Response => {
  const entry = (e: SitemapIndexEntry) =>
    `<sitemap><loc>${xml(e.url)}</loc>${
      e.lastModified === undefined ? '' : `<lastmod>${new Date(e.lastModified).toISOString()}</lastmod>`
    }</sitemap>`
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemaps.map(entry).join('\n')}\n</sitemapindex>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8' } },
  )
}

type OneOrMany = string | ReadonlyArray<string>

/** A group of `robots.txt` rules: the crawlers it is for (default every one) and the paths they may or may not crawl. */
export interface RobotsRule {
  readonly userAgent?: OneOrMany
  readonly allow?: OneOrMany
  readonly disallow?: OneOrMany
}

/** What `robots` writes: its rule groups, and the sitemaps' absolute URLs. */
export interface Robots {
  readonly rules: RobotsRule | ReadonlyArray<RobotsRule>
  readonly sitemap?: OneOrMany
}

const many = (v: OneOrMany | undefined): ReadonlyArray<string> =>
  v === undefined ? [] : typeof v === 'string' ? [v] : v

/** A `robots.txt` (`text/plain`) of `robots`, for a Controller at `/robots.txt`. A line break in a value is dropped. */
export const robots = ({ rules, sitemap: maps }: Robots): Response => {
  const line = (name: string, value: string) => `${name}: ${value.replace(/[\r\n]/g, '')}`
  const group = (r: RobotsRule) =>
    [
      ...(many(r.userAgent).length ? many(r.userAgent) : ['*']).map((a) => line('User-agent', a)),
      ...many(r.allow).map((p) => line('Allow', p)),
      ...many(r.disallow).map((p) => line('Disallow', p)),
    ].join('\n')
  const groups = (Array.isArray(rules) ? rules : [rules]) as ReadonlyArray<RobotsRule>
  const text = [...groups.map(group), ...many(maps).map((m) => line('Sitemap', m))].join('\n\n')
  return new Response(`${text}\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
}

/** A web app manifest's members, as the browser reads them (`name`, `start_url`, `icons`, ...). */
export interface WebManifest {
  readonly name: string
  readonly [member: string]: unknown
}

/** The web app manifest (`application/manifest+json`), for a Controller at `/manifest.webmanifest`. */
export const manifest = (members: WebManifest): Response =>
  new Response(JSON.stringify(members), { headers: { 'content-type': 'application/manifest+json' } })

/** One entry of an Atom feed: its absolute URL (also its id), title, when it last changed, and optionally more. */
export interface FeedEntry {
  readonly url: string
  readonly title: string
  readonly updated: string | Date
  readonly published?: string | Date
  readonly author?: string
  readonly summary?: string
}

/** An Atom feed: its own absolute URL (also its id), its title, the page it is about, and its entries. */
export interface Feed {
  readonly url: string
  readonly title: string
  /** The page the feed follows, such as the home page or an author's profile. */
  readonly page?: string
  readonly entries: ReadonlyArray<FeedEntry>
}

/**
 * An Atom feed (`application/atom+xml`) of `feed`, for a Controller at a path such as `/feed.xml`. Its `updated` is
 * its newest entry's, or the epoch when it has none.
 */
export const atomFeed = (feed: Feed): Response => {
  const date = (value: string | Date) => new Date(value).toISOString()
  const updated = feed.entries.reduce(
    (latest, e) => (date(e.updated) > latest ? date(e.updated) : latest),
    date(new Date(0)),
  )
  const entry = (e: FeedEntry) =>
    [
      `<entry><id>${xml(e.url)}</id><title>${xml(e.title)}</title>`,
      `<link href="${xml(e.url)}"/><updated>${date(e.updated)}</updated>`,
      e.published === undefined ? '' : `<published>${date(e.published)}</published>`,
      e.author === undefined ? '' : `<author><name>${xml(e.author)}</name></author>`,
      e.summary === undefined ? '' : `<summary>${xml(e.summary)}</summary>`,
      '</entry>',
    ].join('')
  return new Response(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<feed xmlns="http://www.w3.org/2005/Atom">',
      `<id>${xml(feed.url)}</id><title>${xml(feed.title)}</title><updated>${updated}</updated>`,
      `<link rel="self" href="${xml(feed.url)}"/>`,
      ...(feed.page === undefined ? [] : [`<link href="${xml(feed.page)}"/>`]),
      ...feed.entries.map(entry),
      '</feed>',
      '',
    ].join('\n'),
    { headers: { 'content-type': 'application/atom+xml; charset=utf-8' } },
  )
}
