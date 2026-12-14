// Login, register, comment and follow with JavaScript off: each page is read as server HTML, and each form is submitted
// the way a browser with no script does (the submit button's `formaction`, the form's named fields), following the
// redirect with the cookies it set.
// @ts-expect-error jsdom ships no types
import { JSDOM } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'

// One in-memory database for this file, set before `server.ts` reads it.
vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})

const { app } = await import('../server')

const ORIGIN = 'http://conduit.test'

/** A browser with no script: its cookies, and the page it shows. */
const browser = () => {
  const cookies = new Map<string, string>()
  const keep = (response: Response) => {
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';')
      const i = pair!.indexOf('=')
      if (line.includes('Max-Age=0')) cookies.delete(pair!.slice(0, i))
      else cookies.set(pair!.slice(0, i), pair!.slice(i + 1))
    }
  }
  const cookie = () => [...cookies].map(([k, v]) => `${k}=${v}`).join('; ')
  let page: { url: string; document: Document }

  const open = async (path: string) => {
    const response = await app.fetch(
      new Request(`${ORIGIN}${path}`, { headers: { accept: 'text/html', cookie: cookie() } }),
    )
    keep(response)
    if (path.includes('?attempt=')) expect(response.headers.get('cache-control')).toBe('private, no-store')
    page = { url: `${ORIGIN}${path}`, document: new JSDOM(await response.text()).window.document }
    return page.document
  }

  /** Fills the named fields of the form holding `button`, then submits it as a browser with no script does. */
  const submit = async (button: string, values: Record<string, string> = {}, file?: File) => {
    const submitter = page.document.querySelector<HTMLButtonElement>(button)!
    expect(submitter, `${button} missing on ${page.url}`).not.toBeNull()
    const form = submitter.form!
    for (const [name, value] of Object.entries(values))
      (form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement).value = value
    expect(submitter.getAttribute('formmethod')).toBe('post')
    const fields =
      submitter.getAttribute('formenctype') === 'multipart/form-data' ? new FormData() : new URLSearchParams()
    for (const el of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[name], textarea[name]')) {
      if (el.type === 'file' && fields instanceof FormData)
        fields.append(el.name, file ?? new File([], '', { type: 'application/octet-stream' }))
      else fields.append(el.name, el.value)
    }
    const response = await app.fetch(
      new Request(new URL(submitter.getAttribute('formaction')!, ORIGIN), {
        method: 'POST',
        body: fields,
        headers: { origin: ORIGIN, referer: page.url, cookie: cookie() },
      }),
    )
    keep(response)
    expect(response.status).toBe(303)
    const to = response.headers.get('location')!
    if (to.includes('?attempt=')) expect(response.headers.get('cache-control')).toBe('private, no-store')
    await open(to)
    return to
  }
  const text = () => page.document.body.textContent!.replace(/\s+/g, ' ')
  const errors = () =>
    Array.from(page.document.querySelectorAll('input[aria-describedby]'), (input) => [
      input.getAttribute('name'),
      page.document.getElementById(input.getAttribute('aria-describedby')!)!.textContent,
    ])
  return { open, submit, text, cookie, errors, document: () => page.document }
}

it('posts a picture and profile together, then shows private image feedback without a script', async () => {
  const member = browser()
  await member.open('/register')
  await member.submit('form button[type=submit]', {
    username: 'nativepic',
    email: 'nativepic@x.io',
    password: 'secret1',
  })
  await member.open('/settings')
  const save = 'button[formenctype="multipart/form-data"]'
  const filename = 'private + photo.gif'
  expect(await member.submit(save, { bio: 'private + bio' }, new File(['GIF89a'], filename))).toBe('/')
  await member.open('/settings')
  expect(member.document().querySelector('textarea')?.value).toBe('private + bio')
  const to = await member.submit(save, { bio: 'secret ? bio' }, new File(['text'], filename))
  expect(to).toMatch(/^\/settings\?attempt=[a-f0-9-]{36}$/)
  expect(member.errors()).toEqual([['image', expect.stringContaining('PNG')]])
  const privatePath = /^\/settings\?attempt=[a-f0-9-]{36}$/
  expect(await member.submit(save, {}, new File([new Uint8Array(1048577)], filename))).toMatch(privatePath)
  expect(member.errors()).toEqual([['image', expect.stringContaining('1 MiB')]])
  for (let i = 3; i < 10; i++) expect(await member.submit(save, {}, new File(['text'], filename))).toMatch(privatePath)
  expect(await member.submit(save, { bio: 'secret + bio' }, new File(['GIF89a'], filename))).toMatch(privatePath)
  expect(member.text()).toMatch(/Try again in \d+ seconds/)
  expect(member.errors()).toEqual([])
  expect(await member.submit(save, { bio: 'retained' })).toBe('/')
})

describe('language switch', () => {
  const post = (returnTo: string, locale = 'en', headers = {}, origin = ORIGIN) =>
    app.fetch(
      new Request(`${origin}/language`, {
        method: 'POST',
        headers: { origin, ...headers },
        body: new URLSearchParams({ locale, returnTo }),
      }),
    )
  it.each([
    '//other.test',
    'https://other.test',
    '/\\evil',
    '/article/%5C',
    '/article/%0a',
    '/article/x#y',
    '/article/%',
    '/article/..',
    '/api/articles',
    '/de/settings',
    '/missing',
    '/language',
  ])('rejects %s without writing a cookie', async (path) => {
    const response = await post(path)
    expect([response.status, response.headers.get('set-cookie')]).toEqual([400, null])
  })
  it('rejects repeated fields, malformed payloads and an oversized switch', async () => {
    for (const body of [
      'locale=en&locale=de&returnTo=%2F',
      'locale=en&returnTo=%2Farticle%2F%ZZ',
      'locale=de',
      'locale=en&returnTo=%2Farticle%2F%FF',
    ]) {
      const response = await app.fetch(
        new Request(`${ORIGIN}/language`, {
          method: 'POST',
          headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded' },
          body,
        }),
      )
      expect([response.status, response.headers.get('set-cookie')]).toEqual([400, null])
    }
    expect((await post('/?q=' + 'x'.repeat(1024 * 1024))).status).toBe(413)
  })
  it('refuses unsupported and foreign writes', async () => {
    expect((await post('/', 'fr')).status).toBe(400)
    expect((await post('/', 'de', { origin: 'https://other.test' })).status).toBe(403)
    expect((await post('/', 'de', { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
  })
  it('writes one host-only choice, Secure only over HTTPS', async () => {
    for (const origin of [ORIGIN, 'https://conduit.test']) {
      const response = await post('/?q=x&q=y', 'de', {}, origin)
      expect(response.status).toBe(303)
      expect(response.headers.get('location')).toBe('/de?q=x&q=y')
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(response.headers.getSetCookie()).toHaveLength(1)
      const cookie = response.headers.get('set-cookie')!
      for (const attribute of ['conduit_lang=de', 'Path=/', 'Max-Age=31536000', 'HttpOnly', 'SameSite=Lax'])
        expect(cookie).toContain(attribute)
      expect(cookie).not.toMatch(/domain=/i)
      expect(cookie.includes('Secure')).toBe(origin.startsWith('https:'))
    }
  })
  it.each<Record<string, string>>([{}, { 'sec-fetch-site': 'same-origin' }])(
    'terminates on English Home without cookie storage: %o',
    async (headers) => {
      const response = await post('/?x=a%20b&x=2', 'en', headers)
      const to = response.headers.get('location')
      expect(to).toBe('/?x=a%20b&x=2' + ('sec-fetch-site' in headers ? '' : '&__sleek_lang=en'))
      const home = await app.fetch(new Request(`${ORIGIN}${to}`, { headers: { ...headers, 'accept-language': 'de' } }))
      expect([home.status, home.headers.get('content-language'), home.headers.get('set-cookie')]).toEqual([
        200,
        'en',
        null,
      ])
      expect(await home.text()).toContain('name="returnTo" value="/?x=a%20b&amp;x=2"')
    },
  )
})

describe('with JavaScript off', () => {
  const button = 'form button[type=submit]'
  const details = (username: string) => ({ username, email: `${username}@x.io`, password: 'private+test&123' })
  it('keeps German Settings feedback and success on fixed local paths even with a forged _next', async () => {
    const member = browser()
    await member.open('/register')
    await member.submit(button, details('germanpic'))
    await member.open('/de/settings?private=secret')
    const save = 'button[formenctype="multipart/form-data"]'
    const path = await member.submit(save, { _next: '//other.test/?secret' }, new File(['text'], 'secret.gif'))
    expect(path).toMatch(/^\/de\/settings\?attempt=[a-f0-9-]{36}$/)
    expect(member.errors()).toEqual([['image', 'Wähle ein Bild im Format PNG, JPEG, GIF oder WebP.']])
    expect(await member.submit(save, { _next: '/settings?private=secret' })).toBe('/de')
  })

  it('keeps registration feedback and success under the German Base', async () => {
    const visitor = browser()
    await visitor.open('/de/register?private=secret')
    const values = details('germanreg')
    const path = await visitor.submit(button, { ...values, password: '', _next: 'https://other.test' })
    expect(path).toMatch(/^\/de\/register\?attempt=[a-f0-9-]{36}$/)
    expect(visitor.errors()).toEqual([['password', 'Gib ein Passwort ein.']])
    expect(await visitor.submit(button, { ...values, _next: '/de//other.test' })).toBe('/de')
  })

  it('describes all blank and missing German registration fields', async () => {
    const visitor = browser()
    await visitor.open('/de/register')
    const expected = [
      ['username', 'Gib einen Benutzernamen ein.'],
      ['email', 'Gib deine E-Mail-Adresse ein.'],
      ['password', 'Gib ein Passwort ein.'],
    ]
    await visitor.submit(button)
    expect(visitor.errors()).toEqual(expected)
    for (const field of visitor.document().querySelectorAll('input:not([type=hidden])')) field.remove()
    await visitor.submit(button)
    expect(visitor.errors()).toEqual(expected)
  })

  it('describes invalid German registration fields when submitted twice', async () => {
    const visitor = browser()
    const page = await visitor.open('/de/register')
    for (const field of page.querySelectorAll('input:not([type=hidden])')) field.after(field.cloneNode())
    await visitor.submit(button, details('duplicatefields'))
    expect(visitor.errors()).toEqual([
      ['username', 'Prüfe deinen Benutzernamen.'],
      ['email', 'Prüfe deine E-Mail-Adresse.'],
      ['password', 'Prüfe dein Passwort.'],
    ])
  })

  it('identifies both taken German registration fields without echoing their values', async () => {
    const owner = browser()
    const values = details('reserviert42')
    await owner.open('/register')
    await owner.submit(button, values)
    const visitor = browser()
    await visitor.open('/de/register')
    await visitor.submit(button, values)
    expect(visitor.errors()).toEqual([
      ['username', 'Dieser Benutzername ist bereits vergeben.'],
      ['email', 'Diese E-Mail-Adresse ist bereits vergeben.'],
    ])
    for (const value of Object.values(values)) expect(visitor.document().body.innerHTML).not.toContain(value)
  })

  it.each(['both', 'username'])('corrects %s taken on the first private return', async (kind) => {
    const owner = browser()
    await owner.open('/register')
    const values = details(`reserved${kind}`)
    await owner.submit(button, { ...values, password: 'otherSecret' })
    if (kind === 'username') values.email = 'available@x.io'
    const visitor = browser()
    await visitor.open('/register?error=Forbidden&value=secret')
    const path = await visitor.submit(button, values)
    expect(path).toMatch(/^\/register\?attempt=[\w-]+$/)
    for (const value of Object.values(values)) {
      expect(decodeURIComponent(path)).not.toContain(value)
      expect(visitor.document().body.innerHTML).not.toContain(value)
    }
    expect(visitor.errors()).toEqual(
      kind === 'both'
        ? [
            ['username', 'Username is taken'],
            ['email', 'Email is taken'],
          ]
        : [['username', 'Username is taken']],
    )
    expect(visitor.document().querySelector<HTMLInputElement>('input[type=password]')!.value).toBe('')
    const fresh = details(`corrected${kind}`)
    expect(await visitor.submit(button, fresh)).toBe('/')
    expect(visitor.text()).toContain(fresh.username)
    expect(visitor.errors()).toEqual([])
  })
  it('keeps a blank password private and accepts one corrected retry', async () => {
    const visitor = browser()
    const values = details('blankretry')
    await visitor.open('/register?error=TooManyRequests')
    expect(visitor.text()).not.toContain('Too many attempts')
    const path = await visitor.submit(button, { ...values, password: '' })
    expect(path).toMatch(/^\/register\?attempt=[\w-]+$/)
    expect(decodeURIComponent(path)).not.toContain(values.username)
    expect(visitor.errors()).toEqual([['password', 'Enter your password']])
    expect(visitor.document().querySelector('script[data-sleek-hydrate]')?.textContent ?? '').not.toContain(
      'Enter your password',
    )
    expect(await visitor.submit(button, values)).toBe('/')
    expect(visitor.text()).toContain(values.username)
    expect(visitor.errors()).toEqual([])
  })

  it('does not transfer errors to a copied link, reload or fresh form', async () => {
    const visitor = browser()
    await visitor.open('/register')
    const path = await visitor.submit(button, { ...details('privatecopy'), password: '' })
    expect(visitor.errors()).toHaveLength(1)
    for (const [reader, url] of [
      [browser(), path],
      [visitor, path],
      [visitor, '/register'],
    ] as const) {
      await reader.open(url)
      expect(reader.errors()).toEqual([])
    }
  })

  it.each(['en', 'de'])('shows only a form refusal after the email limit in %s', async (locale) => {
    const visitor = browser()
    await visitor.open(locale === 'de' ? '/de/register' : '/register')
    for (let n = 0; n < 6; n++) await visitor.submit(button, { ...details(`throttled${locale}`), password: '' })
    expect(visitor.errors()).toEqual([])
    expect(visitor.document().getElementById('register-error')?.textContent).toBe(
      locale === 'de'
        ? 'Zu viele Versuche. Warte eine Minute und versuche es erneut.'
        : 'Too many attempts: wait a minute and try again',
    )
  })

  it('keeps leading zeroes in a username and ignores hostile success targets', async () => {
    const visitor = browser()
    await visitor.open('/register')
    expect(await visitor.submit(button, { ...details('007'), _next: '//other.test' })).toBe('/')
    expect(visitor.document().querySelector('a[href="/profile/007"]')?.textContent?.trim()).toBe('007')
  })

  it('register, then sign in; a wrong password comes back to the form with a message', async () => {
    const ann = browser()
    await ann.open('/register')
    expect(
      await ann.submit('form button[type=submit]', { username: 'ann', email: 'ann@x.io', password: 'secret1' }),
    ).toBe('/')
    expect(ann.text()).toContain('ann')

    const again = browser()
    await again.open('/login')
    expect(await again.submit('form button[type=submit]', { email: 'ann@x.io', password: 'wrong' })).toBe(
      '/login?error=Forbidden',
    )
    expect(again.text()).toContain('Check what you entered and try again')
    expect(await again.submit('form button[type=submit]', { email: 'ann@x.io', password: 'secret1' })).toBe('/')
    expect((await again.open('/settings')).querySelector('input[type=email]')).not.toBeNull()
  })

  it.each(['', '/de'])('returns failed comments under %s without echoing unknown tags', async (base) => {
    const author = browser()
    await author.open('/register')
    await author.submit(button, details(base ? 'deauthor' : 'enauthor'))
    const slug = base ? 'kommentar' : 'comment'
    await app.fetch(
      new Request(`${ORIGIN}/_sleek/fn/ArticlesApi.create`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json', cookie: author.cookie() },
        body: JSON.stringify({ title: slug, description: 'Title', body: 'Settings' }),
      }),
    )
    const path = `${base}/article/${slug}`
    await author.open(path)
    expect(await author.submit('form.comment-form button', { 'comment[body]': '' })).toBe(
      `${path}?error=ValidationError`,
    )
    expect(author.document().querySelector('.error-messages')?.textContent).toBe(
      base ? 'Prüfe deine Eingaben und versuche es erneut.' : 'Check what you entered and try again',
    )
    for (const [tag, en, de] of [
      ['untrusted', 'Something went wrong: try again', 'Etwas ist schiefgegangen. Versuche es erneut.'],
      ['Unauthorized', 'Your session has ended: sign in again', 'Deine Sitzung ist abgelaufen. Melde dich erneut an.'],
      [
        'TooManyRequests',
        'Too many attempts: wait a minute and try again',
        'Zu viele Versuche. Warte eine Minute und versuche es erneut.',
      ],
      ['DecodeError', 'Check what you entered and try again', 'Prüfe deine Eingaben und versuche es erneut.'],
      ['Forbidden', 'Check what you entered and try again', 'Prüfe deine Eingaben und versuche es erneut.'],
    ] as const) {
      await author.open(`${path}?error=${tag}`)
      expect(author.document().querySelector('.error-messages')?.textContent).toBe(base ? de : en)
    }
    await author.open(path)
    expect(await author.submit('form.comment-form button', { 'comment[body]': 'Delete Article' })).toBe(path)
    expect(author.document().querySelector('.card-text')?.textContent).toBe('Delete Article')
  })

  it.each(['', '/de'])('keeps the login guard and Form return under %s', async (base) => {
    const name = base ? 'guardde' : 'guarden'
    const account = browser()
    await account.open('/register')
    await account.submit(button, details(name))
    const reader = browser()
    const guarded = await app.fetch(new Request(`${ORIGIN}${base}/settings`))
    expect(guarded.headers.get('location')).toBe(`${base}/login`)
    await reader.open(`${base}/login`)
    const { email, password } = details(name)
    expect(await reader.submit(button, { email, password: 'wrong' })).toBe(`${base}/login?error=Forbidden`)
    expect(reader.document().querySelector('.error-messages')?.textContent).toBe(
      base ? 'Prüfe deine Eingaben und versuche es erneut.' : 'Check what you entered and try again',
    )
    expect(await reader.submit(button, { email, password })).toBe(base || '/')
    expect(reader.text()).toContain(name)
  })

  it('comments on an article', async () => {
    const cy = browser()
    await cy.open('/register')
    await cy.submit('form button[type=submit]', { username: 'cy', email: 'cy@x.io', password: 'secret1' })
    await app.fetch(
      new Request(`${ORIGIN}/_sleek/fn/ArticlesApi.create`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json', cookie: cy.cookie() },
        body: JSON.stringify({ title: 'No script', description: 'd', body: 'b' }),
      }),
    )
    const bob = browser()
    await bob.open('/register')
    await bob.submit('form button[type=submit]', { username: 'bob', email: 'bob@x.io', password: 'secret1' })

    await bob.open('/article/no-script')
    expect(await bob.submit('form.comment-form button', { 'comment[body]': 'Read without a script' })).toBe(
      '/article/no-script',
    )
    expect(bob.text()).toContain('Read without a script')
  })

  it('follows and unfollows a profile', async () => {
    const author = browser()
    await author.open('/register')
    await author.submit(button, details('author'))
    const reader = browser()
    await reader.open('/register')
    await reader.submit(button, details('reader'))
    await reader.open('/profile/author')
    expect(await reader.submit('form.follow button')).toBe('/profile/author')
    expect(reader.text()).toContain('Unfollow author')
    await reader.submit('form.follow button')
    expect(reader.text()).not.toContain('Unfollow author')
  })
})
