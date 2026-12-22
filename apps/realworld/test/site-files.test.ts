// The files crawlers and browsers ask the site for: the sitemap of articles, robots.txt, the web app manifest, and each
// article's Open Graph card.
import { describe, expect, it, vi } from 'vitest'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { inDocument } from '@sleekstack/start/node'
import { checkTouchIcons } from './touch-icons'

// One in-memory database for this file, set before `server.ts` reads it.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
  process.env.SLEEK_RUNTIME_PUBLIC = 'PUBLIC_CONDUIT_URL'
  process.env.PUBLIC_CONDUIT_URL = 'https://east.example/'
})

const { app } = await import('../server')

const ORIGIN = 'http://conduit.test'
// Site files name the public origin, as canonical URLs do, not the address the request reached.
const PUBLIC = 'https://east.example'
const get = (path: string) => app.fetch(new Request(`${ORIGIN}${path}`))

/** Registers `name` and publishes an article titled `title` as them. */
const publish = async (name: string, title: string, tagList: string[] = []) => {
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
  await call('ArticlesApi.create', { title, description: `About ${title}`, body: 'b', tagList }, cookie)
}

describe('site files', () => {
  it('serves touch icons alongside the SVG and manifest in development', async () => {
    const vite = await createServer({ logLevel: 'error', server: { port: 0, watch: null } })
    try {
      await vite.listen()
      await checkTouchIcons(
        vite.resolvedUrls!.local[0]!,
        await readFile(new URL('../public/icon.svg', import.meta.url)),
      )
    } finally {
      await vite.close()
    }
  })
  it('a feed reader follows every article, or one author, as Atom', async () => {
    await publish('feeder', 'Fed & Read')
    await publish('other', 'Elsewhere')
    const all = await get('/feed.xml')
    expect(all.headers.get('content-type')).toBe('application/atom+xml; charset=utf-8')
    const text = await all.text()
    expect(text).toContain(`<id>${PUBLIC}/feed.xml</id><title>Conduit</title>`)
    expect(text).toContain(`<entry><id>${PUBLIC}/article/fed-read</id><title>Fed &amp; Read</title>`)
    expect(text).toContain('<author><name>feeder</name></author>')
    const one = await (await get('/feed.xml?author=feeder')).text()
    expect(one).toContain(`<link href="${PUBLIC}/profile/feeder"/>`)
    expect(one).toContain('Fed &amp; Read')
    expect(one).not.toContain('Elsewhere')
  })

  it('the sitemap index names one file per 100 articles; the first lists the home page and the newest articles', async () => {
    await publish('mapper', 'Mapped & listed')
    const index = await get('/sitemap.xml')
    expect(index.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    expect(await index.text()).toContain(`<sitemap><loc>${PUBLIC}/sitemap/0.xml</loc></sitemap>\n</sitemapindex>`)
    const res = await get('/sitemap/0.xml')
    const xml = await res.text()
    expect(xml).toContain(`<url><loc>${PUBLIC}/</loc><changefreq>hourly</changefreq></url>`)
    expect(xml).toMatch(
      new RegExp(
        `<url><loc>${PUBLIC}/article/mapped-listed</loc><lastmod>\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z</lastmod></url>`,
      ),
    )
    expect([(await get('/sitemap/1.xml')).status, (await get('/sitemap/x.xml')).status]).toEqual([404, 404])
  })

  it("robots.txt keeps crawlers off a viewer's own pages and points them at the sitemap", async () => {
    expect(await (await get('/robots.txt')).text()).toBe(
      'User-agent: *\nAllow: /\nDisallow: /settings\nDisallow: /editor\nDisallow: /feed\nDisallow: /notifications\n\n' +
        `Sitemap: ${PUBLIC}/sitemap.xml\n`,
    )
  })

  it('the manifest names the app and its icon, which the document links', async () => {
    const res = await get('/manifest.webmanifest')
    expect([res.headers.get('content-type'), await res.json()]).toMatchObject([
      'application/manifest+json',
      { name: 'Conduit', start_url: '/', icons: [{ src: '/icon.svg' }] },
    ])
  })

  it('wraps prepared feeds with the same localized Metadata as live requests', async () => {
    const document = async (path: string) => {
      const page = await get(path)
      const html = await inDocument(page, '<html><head></head><body><div id="app"></div></body></html>').text()
      return html.split('</head>')[0]!
    }
    await publish('traveler', 'River', ['travel'])
    const targets = [
      ['/', 'en', 'Global Feed', 'A place to share your knowledge.'],
      ['/de', 'de', 'Alle Artikel', 'Ein Ort, um dein Wissen zu teilen.'],
      ['/tag/travel', 'en', '#travel | Global Feed', 'Read articles tagged #travel on Conduit.'],
      ['/de/tag/travel', 'de', '#travel | Alle Artikel', 'Lies Artikel zum Thema #travel auf Conduit.'],
    ] as const
    const heads = new Map<string, string>()
    for (const [path] of targets) heads.set(path, await document(path))
    expect(await app.prerender()).toEqual(expect.arrayContaining([...heads.keys()]))
    for (const [path, lang, title, description] of [...targets].reverse()) {
      const live = heads.get(path)!
      expect(await document(path)).toBe(live)
      expect(live).toContain(`<html lang="${lang}">`)
      expect(live).toContain(`<title>${title}`)
      expect(live).toContain(`<meta name="description" content="${description}">`)
      expect(live).toContain(`<link rel="canonical" href="https://east.example${path}">`)
      expect(live).toContain(`<meta property="og:url" content="https://east.example${path}">`)
    }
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
    expect(page.status).toBe(200)
    expect(await page.text()).not.toContain('data-sleek-swap')
    const head = decodeURIComponent(page.headers.get('x-sleek-head')!)
    const href = 'https://east.example/article/carded'
    expect(head).toContain(`<link rel="canonical" href="${href}">`)
    expect(head).toContain(`<meta property="og:url" content="${href}">`)
    expect(head).toContain(`<meta property="og:image" content="${href}/opengraph-image.png">`)
  })
})
