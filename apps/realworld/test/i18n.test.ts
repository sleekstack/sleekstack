import { describe, expect, it, vi } from 'vitest'

// One in-memory database for this file, set before `server.ts` reads it.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app } = await import('../server')

const ORIGIN = 'http://conduit.test'

const call = (id: string, input: unknown, cookie?: string) =>
  app.fetch(
    new Request(`${ORIGIN}/_sleek/fn/${id}`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: JSON.stringify(input),
    }),
  )

const get = (path: string, headers: Record<string, string> = {}) =>
  app.fetch(new Request(`${ORIGIN}${path}`, { headers: { accept: 'text/html', ...headers } }))

describe('German under /de', () => {
  it('renders the shell and previews in German, every link under /de, and says so in Content-Language', async () => {
    const registered = await call('IdentityApi.register', { username: 'jo', email: 'jo@x.io', password: 'secret1' })
    const jo = registered.headers.getSetCookie()[0]!.split(';')[0]!
    await call('ArticlesApi.create', { title: 'Hallo Welt', description: 'd', body: 'b', tagList: ['gruss'] }, jo)
    const res = await get('/de')
    const body = await res.text()
    expect(res.headers.get('content-language')).toBe('de')
    expect(body).toContain('Startseite')
    expect(body).toContain('Alle Artikel')
    expect(body).toContain('Weiterlesen...')
    expect(body).toMatch(/<span class="date">(<!--[^>]*-->)?\d+\. \w+ \d{4}/)
    expect(body).toContain('href="/de/article/hallo-welt"')
    expect(body).toContain('href="/de/tag/gruss"')
    expect(body).toContain('<a href="/" hreflang="en" lang="en">English</a>')
  })

  it('keeps English at / with a link to German', async () => {
    const res = await get('/')
    const body = await res.text()
    expect(res.headers.get('content-language')).toBeNull()
    expect(body).toContain('Global Feed')
    expect(body).toContain('href="/article/hallo-welt"')
    expect(body).toContain('<a href="/de" hreflang="de" lang="de">Deutsch</a>')
  })

  it('serves every page under /de: an article, and a guarded page sends to the German sign-in', async () => {
    expect((await get('/de/article/hallo-welt')).status).toBe(200)
    const guarded = await get('/de/settings')
    expect([guarded.status, guarded.headers.get('location')]).toEqual([302, '/de/login'])
  })

  it('sends a visitor who opens / and prefers German to /de, not one following a link', async () => {
    const german = { 'accept-language': 'de-DE,de;q=0.9,en;q=0.5' }
    const opened = await get('/', { ...german, 'sec-fetch-site': 'none' })
    expect([opened.status, opened.headers.get('location')]).toEqual([302, '/de'])
    expect((await get('/', { ...german, 'sec-fetch-site': 'same-origin' })).status).toBe(200)
    expect((await get('/', { 'accept-language': 'en', 'sec-fetch-site': 'none' })).status).toBe(200)
  })
})
