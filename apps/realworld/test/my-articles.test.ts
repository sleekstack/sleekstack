import { type Navigation, startRouter } from '@sleekstack/router'
import { PublicValues, readPublicValues } from '@sleekstack/start/client'
import { flush } from '@sleekstack/testing'
import { Layer } from 'effect'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import { builtinEnvironments } from 'vitest/runtime'
import { publicDeclarations } from '../modules/shared/site'
import { layOutRows } from './layout'

vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
  process.env.SLEEK_JOBS_WORKER = 'false'
})
const { app } = await import('../server')
const { pages } = await import('../app')
const { AppLive, QueriesLive } = await import('../layers')
const { default: ServerServicesLive } = await import('virtual:sleek/server')
const browser = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: 'http://conduit.test/' } })
layOutRows()
window.scrollTo = vi.fn() as never
afterAll(() => browser.teardown(globalThis))
let nav: Navigation | undefined
const onError = vi.fn()
const close = async () => {
  await nav?.dispose()
  nav = undefined
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  expect(onError).not.toHaveBeenCalled()
}
afterEach(async () => {
  vi.useRealTimers()
  await close()
})

const request = (path: string, cookie: string, init?: RequestInit) => {
  const headers = new Headers(init?.headers)
  if (cookie) headers.set('cookie', cookie)
  if (init) headers.set('origin', location.origin)
  return app.fetch(new Request(new URL(path, location.origin), { ...init, headers }))
}
const rpc = async (id: string, input: unknown, cookie = '') => {
  const response = await request(`/_sleek/fn/${id}`, cookie, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })
  const result = await response.json()
  expect(result._tag).toBe('Success')
  return { cookie: response.headers.getSetCookie()[0]?.split(';')[0], value: result.value }
}
let nextUser = 0
const register = async () => {
  const username = `author${++nextUser}`
  return (await rpc('IdentityApi.register', { username, email: `${username}@x.io`, password: 'secret1' })).cookie!
}
const seed = async (titles = ['Alpha', 'Alpine', 'Beta']) => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.UTC(2026, 0, 1))
  const owner = await register()
  const reader = await register()
  const articles = []
  for (const [i, title] of titles.entries()) {
    vi.setSystemTime(Date.UTC(2026, 0, i + 1))
    const { value } = await rpc('ArticlesApi.create', { title, description: title, body: title, tagList: [] }, owner)
    const slug: string = value.slug
    const fans = [[owner, reader], [], [reader]][i]!
    for (const fan of fans) await rpc('ArticlesApi.favorite', { slug }, fan)
    articles.push({ slug, title, date: `January ${i + 1}, 2026`, count: String(fans.length) })
  }
  return { owner, reader, articles }
}
type Entry = Awaited<ReturnType<typeof seed>>['articles'][number]
const section = () => document.querySelector<HTMLElement>('.my-articles')!
const rows = () => [...section().querySelectorAll('tbody tr')]
const check = (entries: Entry[], selected: string[] = []) => {
  const header = section().querySelector('thead tr')!
  expect([...header.children].map((c) => c.tagName)).toEqual(['TH', 'TH', 'TH', 'TH'])
  expect(header.querySelectorAll('th:first-child input')).toHaveLength(1)
  expect(
    [...header.querySelectorAll('th[scope=col] button')].map((button) => button.textContent!.split(' ')[0]),
  ).toEqual(['Title', 'Published', 'Favorites'])
  expect(
    rows().map((row) => {
      expect([...row.children].map((c) => c.tagName)).toEqual(['TD', 'TD', 'TD', 'TD'])
      const [first, second, date, count] = row.children
      const link = second!.querySelector('a')!
      return [
        link.getAttribute('href'),
        link.textContent,
        date!.textContent,
        count!.textContent,
        first!.querySelector('input')!.checked,
      ]
    }),
  ).toEqual(entries.map((a) => [`/article/${a.slug}`, a.title, a.date, a.count, selected.includes(a.slug)]))
  expect(section().querySelectorAll('a, input[type=checkbox], button.sort')).toHaveLength(entries.length * 2 + 4)
}
const open = async (owner: string, entries: Entry[]) => {
  const response = await request('/settings', owner)
  expect(response.status).toBe(200)
  const html = await response.text()
  const raw = [...html.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/gs)]
  expect(raw.map(([, body]) => body.replace(/<(th|td)\b[^>]*>.*?<\/\1>/gs, '$1'))).toEqual([
    'th'.repeat(4),
    ...entries.map(() => 'td'.repeat(4)),
  ])
  history.replaceState(null, '', '/settings')
  const container = document.body.appendChild(document.createElement('div'))
  container.innerHTML = html
  check(entries)
  const nodes = [...section().querySelectorAll('*')]
  const fetch = vi.fn((path: string, init: RequestInit) => request(path, owner, init))
  vi.stubGlobal('fetch', fetch)
  nav = await startRouter(pages, {
    container,
    onError,
    layer: Layer.provideMerge(
      Layer.mergeAll(AppLive, QueriesLive, Layer.succeed(PublicValues, readPublicValues(publicDeclarations, null))),
      ServerServicesLive,
    ),
  })
  await flush()
  expect(fetch).not.toHaveBeenCalled()
  const hydrated = section().querySelectorAll('*')
  expect(hydrated).toHaveLength(nodes.length)
  nodes.forEach((node, i) => expect(hydrated[i]).toBe(node))
  check(entries)
  return fetch
}
const click = async (selector: string) => {
  section().querySelector<HTMLElement>(selector)!.click()
  await flush()
}
const filter = async (value: string) => {
  const input = section().querySelector<HTMLInputElement>('.title-filter')!
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flush()
}

it('opens both title links from the server response and from fresh hydrated Settings pages', async () => {
  const { owner, articles } = await seed(['First', 'Second'])
  for (const article of articles) {
    const path = `/article/${article.slug}`
    const page = new DOMParser().parseFromString(await (await request('/settings', owner)).text(), 'text/html')
    const href = page.querySelector(`.my-articles a[href="${path}"]`)!.getAttribute('href')!
    const direct = new DOMParser().parseFromString(await (await request(href, owner)).text(), 'text/html')
    const articlePage = direct.querySelector<HTMLTemplateElement>('template[data-sleek-swap]')?.content ?? direct
    expect(articlePage.querySelector('.article-page h1')?.textContent).toBe(article.title)
    await open(owner, [...articles].reverse())
    await click(`a[href="${path}"]`)
    expect([location.pathname, document.querySelector('.article-page h1')?.textContent]).toEqual([path, article.title])
    await close()
  }
})

it('redirects guests and prevents another account from listing or deleting the owner’s article', async () => {
  const guest = await request('/settings', '')
  expect([guest.status, guest.headers.get('location')]).toEqual([302, '/login'])
  const { owner, reader, articles } = await seed(['Private list'])
  await open(reader, [])
  expect(section().querySelector('p')?.textContent).toBe('No articles yet.')
  const result = await request('/_sleek/fn/ArticlesApi.delete', reader, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slug: articles[0].slug }),
  })
  expect(await result.json()).toMatchObject({ _tag: 'Failure', error: { _tag: 'Forbidden' } })
  await close()
  await open(owner, articles)
})

it.each(['Alpine', 'Alpha'])('keeps selection by slug through all sorts with second title %s', async (second) => {
  const { owner, articles } = await seed(['Alpha', second, 'Beta'])
  const [a, b, c] = articles
  await open(owner, [c, b, a])
  const toggle = () => click(`tr:has(a[href="/article/${a.slug}"]) input`)
  await toggle()
  check([c, b, a], [a.slug])
  for (const [index, direction, order] of [
    [2, 'ascending', second === 'Alpha' ? [b, a, c] : [a, b, c]],
    [2, 'descending', [c, b, a]],
    [3, 'descending', [c, b, a]],
    [3, 'ascending', [a, b, c]],
    [4, 'descending', [a, c, b]],
    [4, 'ascending', [b, c, a]],
  ] as const) {
    await click(`th:nth-child(${index}) button`)
    check([...order], [a.slug])
    const label = ['Title', 'Published', 'Favorites'][index - 2]
    expect(section().querySelector(`th:nth-child(${index}) button`)?.textContent).toBe(
      `${label} ${direction === 'ascending' ? '▲' : '▼'}`,
    )
    expect([...section().querySelectorAll('th[aria-sort]')].map((th) => th.getAttribute('aria-sort'))).toEqual(
      [2, 3, 4].map((i) => (i === index ? direction : 'none')),
    )
  }
  await toggle()
  check([b, c, a])
  await filter('Al')
  check([b, a])
  await click('thead input')
  check([b, a], [a.slug, b.slug])
  await filter('')
  check([b, c, a], [a.slug, b.slug])
  await filter('missing')
  check([])
  expect(section().querySelector(':scope > p')?.textContent).toBe('No article matches.')
  expect(section().querySelector<HTMLInputElement>('thead input')!.disabled).toBe(true)
  await click('thead input')
  await filter('')
  check([b, c, a], [a.slug, b.slug])
  await click('th:nth-child(3) button')
  check([c, b, a], [a.slug, b.slug])
  await click('th:nth-child(4) button')
  check([a, c, b], [a.slug, b.slug])
})

it('removes only successful deletes and keeps the refused slug selected with its server error', async () => {
  const { owner, reader, articles } = await seed()
  const [a, b, c] = articles
  const fetch = await open(owner, [c, b, a])
  await filter('Al')
  await click('thead input')
  await filter('')
  check([c, b, a], [a.slug, b.slug])
  // Send one delete with a different session so the real server policy rejects it.
  fetch.mockImplementation((path, init) => {
    const refused = path.endsWith('/ArticlesApi.delete') && JSON.parse(String(init.body)).slug === a.slug
    return request(path, refused ? reader : owner, init)
  })
  await click('form button')
  check([c, a], [a.slug])
  expect(section().querySelector('form button')?.textContent).toBe('Delete selected (1)')
  expect(section().querySelector('.error-messages li')?.textContent).toBe('article is not yours')
  await close()
  await open(owner, [c, a])
})
