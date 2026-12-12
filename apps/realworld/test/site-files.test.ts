// The files crawlers and browsers ask the site for: the sitemap of articles, robots.txt, the web app manifest, and each
// article's Open Graph card.
import { describe, expect, it, vi } from 'vitest'

// One in-memory database for this file, set before `server.ts` reads it.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app } = await import('../server')

const ORIGIN = 'http://conduit.test'
const get = (path: string) => app.fetch(new Request(`${ORIGIN}${path}`))

/** Registers `name` and publishes an article titled `title` as them. */
const publish = async (name: string, title: string) => {
  const call = (id: string, input: unknown, cookie = '') =>
    app.fetch(
      new Request(`${ORIGIN}/_sleek/fn/${id}`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json', cookie },
        body: JSON.stringify(input),
      }),
    )
  const registered = await call('IdentityApi.register', { username: name, email: `${name}@x.io`, password: 'secret1' })
  const cookie = registered.headers.getSetCookie()[0]!.split(';')[0]!
  await call('ArticlesApi.create', { title, description: `About ${title}`, body: 'b' }, cookie)
}

describe('site files', () => {
  it('the sitemap index names one file per 100 articles; the first lists the home page and the newest articles', async () => {
    await publish('mapper', 'Mapped & listed')
    const index = await get('/sitemap.xml')
    expect(index.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    expect(await index.text()).toContain(`<sitemap><loc>${ORIGIN}/sitemap/0.xml</loc></sitemap>\n</sitemapindex>`)
    const res = await get('/sitemap/0.xml')
    const xml = await res.text()
    expect(xml).toContain(`<url><loc>${ORIGIN}/</loc><changefreq>hourly</changefreq></url>`)
    expect(xml).toMatch(
      new RegExp(
        `<url><loc>${ORIGIN}/article/mapped-listed</loc><lastmod>\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z</lastmod></url>`,
      ),
    )
    expect([(await get('/sitemap/1.xml')).status, (await get('/sitemap/x.xml')).status]).toEqual([404, 404])
  })

  it("robots.txt keeps crawlers off a viewer's own pages and points them at the sitemap", async () => {
    expect(await (await get('/robots.txt')).text()).toBe(
      'User-agent: *\nAllow: /\nDisallow: /settings\nDisallow: /editor\nDisallow: /feed\nDisallow: /notifications\n\n' +
        `Sitemap: ${ORIGIN}/sitemap.xml\n`,
    )
  })

  it('the manifest names the app and its icon, which the document links', async () => {
    const res = await get('/manifest.webmanifest')
    expect([res.headers.get('content-type'), await res.json()]).toMatchObject([
      'application/manifest+json',
      { name: 'Conduit', start_url: '/', icons: [{ src: '/icon.svg' }] },
    ])
  })

  it('each article has an Open Graph card, named in its page head; no article, no card', async () => {
    await publish('carder', 'Carded')
    const card = await get('/article/carded/opengraph-image.png')
    const png = new Uint8Array(await card.arrayBuffer())
    const view = new DataView(png.buffer)
    expect([card.status, card.headers.get('content-type'), view.getUint32(16), view.getUint32(20)]).toEqual([
      200,
      'image/png',
      1200,
      630,
    ])
    expect((await get('/article/nope/opengraph-image.png')).status).toBe(404)
    const page = await app.fetch(new Request(`${ORIGIN}/article/carded`, { headers: { accept: 'text/html' } }))
    expect(decodeURIComponent(page.headers.get('x-sleek-head')!)).toContain(
      '<meta property="og:image" content="http://localhost:5173/article/carded/opengraph-image.png">',
    )
  })
})
