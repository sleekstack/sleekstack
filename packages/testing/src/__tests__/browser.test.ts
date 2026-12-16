import { expect, it } from 'vitest'
import { browser } from '../browser'

const seen: Array<{ path: string; origin: string | null; cookie: string | null }> = []
const app = {
  fetch: async (request: Request) => {
    const url = new URL(request.url)
    seen.push({ path: url.pathname, origin: request.headers.get('origin'), cookie: request.headers.get('cookie') })
    if (url.pathname === '/login') return new Response('', { headers: { 'set-cookie': 'sid=1; Path=/; HttpOnly' } })
    if (url.pathname === '/logout') return new Response('', { headers: { 'set-cookie': 'sid=; Max-Age=0' } })
    return new Response(`<p>${url.pathname}</p>`)
  },
}
let disposed = 0
const b = await browser({
  url: 'http://site.test/',
  app,
  hydrate: async () => ({ dispose: async () => void disposed++ }),
  intercept: (call) => (call === '/down' ? new Response('down', { status: 503 }) : undefined),
})

it('sends browser calls to the app with the origin and the cookie the app set, until it clears it', async () => {
  await fetch('/login')
  await fetch('/me')
  await fetch('/logout')
  await fetch('/me')
  expect(seen.map((s) => [s.path, s.origin, s.cookie])).toEqual([
    ['/login', 'http://site.test', null],
    ['/me', 'http://site.test', 'sid=1'],
    ['/logout', 'http://site.test', 'sid=1'],
    ['/me', 'http://site.test', null],
  ])
  expect((await fetch('/down')).status).toBe(503)
})

it('opens a page into a container and hydrates it; the next test starts with none', async () => {
  const { html } = await b.open('/home')
  expect([html, b.container.textContent, location.pathname, disposed]).toEqual(['<p>/home</p>', '/home', '/home', 0])
})

it('disposed the previous router', () => {
  expect([disposed, b.nav, b.cookie]).toEqual([1, undefined, ''])
})
