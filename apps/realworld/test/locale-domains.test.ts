import { applyStreamed } from '@sleekstack/ui'
import { inDocument } from '@sleekstack/start/node'
// @ts-expect-error jsdom ships no types
import { JSDOM } from 'jsdom'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const origins = vi.hoisted(() => {
  const en = 'https://en.conduit.test'
  const de = 'https://de.conduit.test'
  vi.stubEnv('CONDUIT_DB', ':memory:')
  vi.stubEnv('SLEEK_RUNTIME_PUBLIC', 'PUBLIC_CONDUIT_URL,PUBLIC_CONDUIT_DE_URL')
  vi.stubEnv('PUBLIC_CONDUIT_URL', en)
  vi.stubEnv('PUBLIC_CONDUIT_DE_URL', de)
  return { en, de }
})
const { app } = await import('../server')
const call = (id: string, input: unknown, cookie = '') =>
  app.fetch(
    new Request(`${origins.en}/_sleek/fn/${id}`, {
      method: 'POST',
      headers: { origin: origins.en, 'content-type': 'application/json', cookie },
      body: JSON.stringify(input),
    }),
  )

beforeAll(async () => {
  const registered = await call('IdentityApi.register', { username: 'jo', email: 'jo@x.io', password: 'secret1' })
  const cookie = registered.headers.getSetCookie()[0]!.split(';')[0]!
  const created = await call('ArticlesApi.create', { title: 'Test', description: 'd', body: 'b', tagList: [] }, cookie)
  expect(created.status).toBe(200)
})

const page = async (url: string, preference: string) => {
  const res = await app.fetch(
    new Request(url, { headers: { cookie: `conduit_lang=${preference}`, 'accept-language': preference } }),
  )
  expect(res.status).toBe(200)
  const html = await inDocument(
    res,
    '<html lang="en"><head></head><body><div id="app"></div></body></html>',
    app.publicTransfer,
  ).text()
  const doc: Document = new JSDOM(html, { url }).window.document
  applyStreamed(doc.body)
  expect(doc.documentElement.lang).toBe(res.headers.get('content-language'))
  return doc
}

describe.each([
  ['en', 'de'],
  ['de', 'en'],
] as const)('%s domain', (locale, other) => {
  const origin = origins[locale]
  const article = `${origin}/article/test`
  it('keeps private registration and Settings returns on the current host without a Base', async () => {
    const username = `domain${locale}`
    const fields = { username, email: `${username}@x.io`, password: 'secret1', _next: '/de' }
    const submit = (method: string, body: FormData | URLSearchParams, cookie = '') =>
      app.fetch(
        new Request(`${origin}/_sleek/form/IdentityApi.${method}?base=/de`, {
          method: 'POST',
          headers: { origin, cookie, referer: `${origin}/de/${method}` },
          body,
        }),
      )
    const failure = await submit('register', new URLSearchParams({ ...fields, password: '' }))
    expect(failure.headers.get('location')).toMatch(/^\/register\?attempt=[a-f0-9-]{36}$/)
    const registered = await submit('register', new URLSearchParams(fields))
    expect(registered.headers.get('location')).toBe('/')
    const cookie = registered.headers
      .getSetCookie()
      .find((line) => line.startsWith('conduit_session='))!
      .split(';')[0]!
    const form = new FormData()
    for (const [key, value] of Object.entries({ ...fields, password: '', bio: 'test' })) form.set(key, value)
    form.set('image', new File(['text'], 'bad.gif'))
    expect((await submit('settings', form, cookie)).headers.get('location')).toMatch(
      /^\/settings\?attempt=[a-f0-9-]{36}$/,
    )
    form.delete('image')
    expect((await submit('settings', form, cookie)).headers.get('location')).toBe('/')
  })
  it.each(['direct', 'Home'])('keeps the language and query from %s', async (entry) => {
    let address = `${article}?ref=feed&tag=a&tag=b`
    if (entry === 'Home') {
      const home = await page(`${origin}/`, other)
      expect(home.documentElement.lang).toBe(locale)
      expect(home.querySelector('nav')?.textContent).toContain(locale === 'de' ? 'Startseite' : 'Home')
      address = home.querySelector<HTMLAnchorElement>('a[href="/article/test"]')!.href
      expect(address).toBe(article)
    }
    const doc = await page(address, other)
    expect(doc.documentElement.lang).toBe(locale)
    expect(doc.body.textContent).toContain(locale === 'de' ? 'Startseite' : 'Home')
    expect(doc.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(article)
    expect(doc.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(article)
    expect(doc.querySelector('form[action="/language"]')).toBeNull()
    const destination = doc.querySelector<HTMLAnchorElement>(`a[hreflang=${other}]`)!.href
    expect(destination).toBe(`${origins[other]}/article/test${new URL(address).search}`)
    const switched = await page(destination, locale)
    expect(switched.querySelector<HTMLAnchorElement>(`a[hreflang=${locale}]`)!.href).toBe(address)
  })
})

it.each(['https://unknown.test', 'https://de.conduit.test:444', 'http://de.conduit.test'])(
  'rejects %s before redirects',
  async (origin) => {
    const res = await app.fetch(
      new Request(`${origin}/de/article/test`, { headers: { 'x-forwarded-host': 'de.conduit.test' } }),
    )
    expect([res.status, res.headers.get('location')]).toEqual([400, null])
  },
)

it.each(['en', 'de'] as const)('keeps %s guards local and redirects only German legacy links', async (locale) => {
  const get = (path: string) => app.fetch(new Request(origins[locale] + path))
  const query = '?ref=mail&tag=a&tag=b'
  const legacy = await get(`/articles/test${query}`)
  expect([legacy.status, legacy.headers.get('location')]).toEqual(
    locale === 'de' ? [308, `/article/test${query}`] : [404, null],
  )
  const old = await get(`/de/article/test${query}`)
  expect([old.status, old.headers.get('location')]).toEqual([308, `${origins.de}/article/test${query}`])
  const guard = await get('/settings')
  expect([guard.status, guard.headers.get('location')]).toEqual([302, '/login'])
})
