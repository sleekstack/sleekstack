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
      cookies.set(pair!.slice(0, i), pair!.slice(i + 1))
    }
  }
  const cookie = () => [...cookies].map(([k, v]) => `${k}=${v}`).join('; ')
  let page: { url: string; document: Document }

  const open = async (path: string) => {
    const response = await app.fetch(
      new Request(`${ORIGIN}${path}`, { headers: { accept: 'text/html', cookie: cookie() } }),
    )
    keep(response)
    page = { url: `${ORIGIN}${path}`, document: new JSDOM(await response.text()).window.document }
    return page.document
  }

  /** Fills the named fields of the form holding `button`, then submits it as a browser with no script does. */
  const submit = async (button: string, values: Record<string, string> = {}) => {
    const submitter = page.document.querySelector<HTMLButtonElement>(button)!
    const form = submitter.form!
    for (const [name, value] of Object.entries(values))
      (form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement).value = value
    expect(submitter.getAttribute('formmethod')).toBe('post')
    const fields = new URLSearchParams()
    for (const el of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[name], textarea[name]'))
      fields.append(el.name, el.value)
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
    await open(to)
    return to
  }
  const text = () => page.document.body.textContent!.replace(/\s+/g, ' ')
  return { open, submit, text, cookie }
}

describe('with JavaScript off', () => {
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

  it('comment on an article, and follow its author', async () => {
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

    await bob.open('/profile/cy')
    expect(await bob.submit('form.follow button')).toBe('/profile/cy')
    expect(bob.text()).toContain('Unfollow cy')
    await bob.submit('form.follow button')
    expect(bob.text()).not.toContain('Unfollow cy')
  })
})
