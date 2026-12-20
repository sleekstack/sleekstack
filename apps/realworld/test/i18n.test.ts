import { Result } from '@sleekstack/core'
import { NetworkError, UploadRefusal } from '@sleekstack/start/client'
import { Cause } from 'effect'
// @ts-expect-error jsdom ships no types
import { CookieJar } from 'jsdom'
import { beforeAll, describe, expect, it, vi } from 'vitest'

// One in-memory database for this file, set before `server.ts` reads it.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app } = await import('../server')

const ORIGIN = 'http://conduit.test'

const inventory = {
  article:
    'views edit delete follow unfollow comment post remove commentsFailed empty or register prompt failed full close loading',
  register: 'requiredUsername requiredEmail requiredPassword',
  editor:
    'title description body tag remove publish failed saved cover publishedCover draftCover privateCover removing removeCover keepCover noCover savingCover conflict invalidCover coverFailed draftFailed',
  settings:
    'heading picture upload image username bio email password weeklyDigest save logout failed articlesFailed mine filter delete selectAll select title published favorites empty noMatch',
  error:
    'session limit invalid retry title titleTooLong description body comment email username takenEmail takenUsername image password cover pictureSize formSize pictureType pictureDuplicate pictureEmpty pictureMissing pictureMalformed uploadWait uploadLimit',
}

it('has one translated message per task and control, independent of authored text', async () => {
  const { taskKeys, tasks } = await import('../app/_messages')
  const keys = Object.entries(inventory).flatMap(([task, names]) => names.split(' ').map((name) => `${task}.${name}`))
  expect([...taskKeys].sort()).toEqual(keys.sort())
  expect(tasks.translator('de').t('article.views', { count: 0 })).toBe('Aufrufe: 0')
  for (const key of taskKeys) {
    const values = { name: 'Settings', tag: 'Title', title: 'Post Comment', count: 1234 }
    const german = tasks.translator('de').t(key, values)
    expect(german).not.toBe(tasks.translator('en').t(key, values))
    expect(german).not.toMatch(/\{\w+\}|^$/)
  }
})

it('gives the same German picture feedback for multipart errors and posted issues', async () => {
  const { tasks } = await import('../app/_messages')
  const { settingsErrors, errorsOf } = await import('../modules/shared/form')
  const { t } = tasks.translator('de')
  const language = { t, failure: t }
  const failed = (error: unknown) => Result.failure(Cause.fail(error))
  const reasons = {
    'file-limit': 'Wähle ein Bild mit höchstens 1 MiB.',
    'body-limit': 'Das Formular ist zu groß. Verkleinere das Bild oder kürze die Kurzbiografie.',
    'wrong-type': 'Wähle ein Bild im Format PNG, JPEG, GIF oder WebP.',
    duplicate: 'Wähle nur ein Bild.',
    empty: 'Das Bild ist leer. Wähle eine andere Datei.',
    missing: 'Wähle das Bild erneut aus.',
    malformed: 'Das Bild konnte nicht gelesen werden. Wähle eine andere Datei.',
  } satisfies Record<UploadRefusal['reason'], string>
  for (const reason of Object.keys(reasons) as UploadRefusal['reason'][]) {
    const issue = { path: ['image'], reason }
    expect(settingsErrors(failed(new UploadRefusal(issue)), undefined, language).image).toBe(reasons[reason])
    expect(settingsErrors(Result.initial(), { issues: [issue] }, language).image).toBe(reasons[reason])
  }
  const network = (status: number, retryAfter?: number) =>
    settingsErrors(
      failed(new NetworkError({ status, ...(retryAfter !== undefined && { retryAfter }) })),
      undefined,
      language,
    ).messages
  expect(network(401)).toEqual([t('error.session')])
  expect(network(403)).toEqual(network(401))
  expect(network(429)).toEqual(['Zu viele Uploads. Versuche es später erneut.'])
  expect(network(429, 1234)).toEqual(['Zu viele Uploads. Versuche es in 1.234 s erneut.'])
  expect(
    settingsErrors(Result.initial(), { issues: [], reason: 'TooManyRequests', retryAfter: 1234 }, language).messages,
  ).toEqual(network(429, 1234))
  expect(errorsOf(failed({ _tag: 'ValidationError', errors: { cover: ['could not be processed'] } }), t)).toEqual([
    'Das Titelbild konnte nicht verarbeitet werden. Wähle ein anderes Bild.',
  ])
})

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
  it('does not apply the mapped German redirect or remove /de without a map', async () => {
    const old = await app.fetch(new Request('https://de.conduit.test/articles/test?ref=mail'))
    expect(old.headers.has('location')).toBe(false)
    expect((await get('/de/settings')).headers.get('location')).toBe('/de/login')
    expect(await (await get('/de')).text()).toContain('href="/de/article/hallo-welt"')
  })

  it('keeps the English guard independent of language headers', async () => {
    expect((await get('/settings')).headers.get('location')).toBe('/login')
    expect((await get('/editor')).headers.get('location')).toBe('/login')
  })
  beforeAll(async () => {
    const registered = await call('IdentityApi.register', { username: 'jo', email: 'jo@x.io', password: 'secret1' })
    const jo = registered.headers.getSetCookie()[0]!.split(';')[0]!
    await call('ArticlesApi.create', { title: 'Hallo Welt', description: 'd', body: 'b', tagList: ['gruss'] }, jo)
  })

  it('renders the shell and previews in German, every link under /de, and says so in Content-Language', async () => {
    const res = await get('/de')
    const body = await res.text()
    expect(res.headers.get('content-language')).toBe('de')
    expect(body).toContain('Startseite')
    expect(body).toContain('Alle Artikel')
    expect(body).toContain('Weiterlesen...')
    expect(body).toMatch(/<span class="date">(<!--[^>]*-->)?\d+\. \p{L}+ \d{4}/u)
    expect(body).toContain('href="/de/article/hallo-welt"')
    expect(body).toContain('href="/de/tag/gruss"')
    expect(body).toContain('action="/language"')
    expect(body).toContain('name="locale" value="en"')
    expect(body).toContain('lang="en">English</button>')
  })

  it('keeps English at / with a switch to German', async () => {
    const res = await get('/')
    const body = await res.text()
    expect(res.headers.get('content-language')).toBe('en')
    expect(body).toContain('Global Feed')
    expect(body).toContain('href="/article/hallo-welt"')
    expect(body).toContain('name="locale" value="de"')
    expect(body).toContain('lang="de">Deutsch</button>')
  })

  it('serves every page under /de: an article, and a guarded page sends to the German sign-in', async () => {
    const article = await get('/de/article/hallo-welt')
    expect([article.status, article.headers.get('content-language')]).toEqual([200, 'de'])
    const guarded = await get('/de/settings')
    expect([guarded.status, guarded.headers.get('location')]).toEqual([302, '/de/login'])
  })

  it.each([
    ['conduit_lang=en', 'de-AT', 200],
    ['conduit_lang=de', 'en', 302],
    ['conduit_lang=de; conduit_lang=de', 'en', 200],
    ['conduit_lang=en; conduit_lang=de', 'de', 302],
    ['conduit_lang=de%00', 'en', 200],
    ['conduit_lang=de; conduit_lang =en', 'en', 200],
    ['conduit_lang=fr', 'de-AT', 302],
    ['', 'de;q=0,en;q=1', 200],
    ['', 'fr', 200],
    ['', 'de-AT', 302],
  ] as const)('resolves %s before %s only on direct entry', async (cookie, accept, status) => {
    const headers = { cookie, 'accept-language': accept }
    const response = await get('/?a=1&a=2', headers)
    expect(response.status).toBe(status)
    expect(response.headers.get('location')).toBe(status === 302 ? '/de?a=1&a=2' : null)
    expect(response.headers.has('set-cookie')).toBe(false)
    expect((await get('/', { ...headers, 'sec-fetch-site': 'same-site' })).status).toBe(200)
    expect((await get('/', { ...headers, referer: `${ORIGIN}/de` })).status).toBe(200)
  })

  it('expires the saved preference after 365 days and falls back to browser language', async () => {
    const response = await app.fetch(
      new Request(`${ORIGIN}/language`, {
        method: 'POST',
        headers: { origin: ORIGIN },
        body: new URLSearchParams({ locale: 'de', returnTo: '/' }),
      }),
    )
    const profile = new CookieJar()
    const now = Date.now()
    profile.setCookieSync(response.headers.get('set-cookie'), ORIGIN, { now: new Date(now) })
    const saved = profile.serializeSync()
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      for (const days of [364, 366]) {
        vi.setSystemTime(now + days * 86400000)
        const cookie = CookieJar.deserializeSync(saved).getCookieStringSync(ORIGIN)
        expect((await get('/', { cookie, 'accept-language': 'en' })).status).toBe(days < 365 ? 302 : 200)
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps prepared tag Metadata independent of opposing preferences', async () => {
    expect(await app.prerender()).toEqual(expect.arrayContaining(['/tag/gruss', '/de/tag/gruss']))
    for (const [base, lang, title] of [
      ['', 'en', 'Global Feed'],
      ['/de', 'de', 'Alle Artikel'],
    ] as const) {
      const page = await get(`${base}/tag/gruss`, { cookie: `conduit_lang=${base ? 'en' : 'de'}` })
      expect(page.headers.get('content-language')).toBe(lang)
      const head = decodeURIComponent(page.headers.get('x-sleek-head')!)
      expect(head).toContain(`<title>#gruss | ${title}`)
      expect(head).toContain(`${base}/tag/gruss">`)
      expect(await page.text()).toContain(`href="${base}/article/hallo-welt"`)
    }
  })

  it.each(['en', 'de'])('a saved %s choice survives explicit article visits', async (locale) => {
    const saved = await app.fetch(
      new Request(`${ORIGIN}/language`, {
        method: 'POST',
        headers: { origin: ORIGIN },
        body: new URLSearchParams({ locale, returnTo: '/article/hallo-welt?x=1&x=2' }),
      }),
    )
    expect(saved.status).toBe(303)
    expect(saved.headers.get('location')).toBe(`${locale === 'de' ? '/de' : ''}/article/hallo-welt?x=1&x=2`)
    const cookie = saved.headers.get('set-cookie')!.split(';')[0]!
    const headers = { cookie, 'accept-language': locale === 'de' ? 'en' : 'de' }
    for (const base of ['', '/de']) {
      const page = await get(`${base}/article/hallo-welt?x=1&x=2`, headers)
      expect(page.headers.get('content-language')).toBe(base ? 'de' : 'en')
      expect(page.headers.has('set-cookie')).toBe(false)
      expect(await page.text()).toContain('name="returnTo" value="/article/hallo-welt?x=1&amp;x=2"')
      expect((await get('/', headers)).status).toBe(locale === 'de' ? 302 : 200)
    }
  })

  it('sends a visitor who opens / and prefers German to /de, not one following a link', async () => {
    const german = { 'accept-language': 'de-DE,de;q=0.9,en;q=0.5' }
    const opened = await get('/', { ...german, 'sec-fetch-site': 'none' })
    expect([opened.status, opened.headers.get('location')]).toEqual([302, '/de'])
    expect((await get('/', { ...german, 'sec-fetch-site': 'same-origin' })).status).toBe(200)
    expect((await get('/', { 'accept-language': 'en', 'sec-fetch-site': 'none' })).status).toBe(200)
  })
})
