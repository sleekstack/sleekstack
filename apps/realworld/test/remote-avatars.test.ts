import type { RemoteImageIO } from '@sleekstack/storage'
import { flush } from '@sleekstack/testing'
import { startRouter } from '@sleekstack/router'
import { Layer } from 'effect'
import sharp from 'sharp'
import { afterAll, expect, it, vi } from 'vitest'
import { builtinEnvironments } from 'vitest/runtime'
import { layOutRows } from './layout'

const origin = 'http://conduit.test'
const provider = 'https://images.test'
const link = `${provider}/photo.png`
const resolve = vi.fn<RemoteImageIO['resolve']>(async () => ['8.8.8.8'])
let now = 0
const request = vi.fn<RemoteImageIO['request']>()
vi.mock('@sleekstack/storage', async (load) => {
  const storage = await load<typeof import('@sleekstack/storage')>()
  return { ...storage, remoteImageIO: { ...storage.remoteImageIO, resolve, request, now: () => now } }
})
const png = await sharp({ create: { width: 512, height: 32, channels: 3, background: 'red' } })
  .png()
  .toBuffer()
request.mockResolvedValue({ status: 200, headers: {}, body: [png], close() {} })
vi.stubEnv('CONDUIT_DB', ':memory:')
vi.stubEnv('CONDUIT_AVATAR_ORIGINS', '')
afterAll(() => vi.unstubAllEnvs())

const site = async () => {
  const { app } = await import('../server')
  const get = (path: string, cookie = '') =>
    app.fetch(new Request(origin + path, { headers: { cookie, authorization: 'Bearer reader', referer: origin } }))
  const call = async (id: string, input?: unknown, cookie = '') => {
    const response = await app.fetch(
      new Request(`${origin}/_sleek/fn/${id}`, {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }),
    )
    const result = await response.json()
    expect(result._tag).toBe('Success')
    return { cookie: response.headers.getSetCookie()[0]?.split(';')[0] ?? cookie, value: result.value }
  }
  const user = async (username: string) =>
    (await call('IdentityApi.register', { username, email: `${username}@x.io`, password: 'secret1' })).cookie
  const author = await user('author')
  await call('IdentityApi.update', { image: link }, author)
  await call('ArticlesApi.create', { title: 'Portrait', description: 'Image sizes', body: 'Body', tagList: [] }, author)
  return { app, get, call, user, author }
}
const path = '/avatars/author?w=64'
const empty = async (response: Response, status: number) => {
  expect(response.status).toBe(status)
  expect(await response.text()).toBe('')
  expect(response.headers.has('location')).toBe(false)
  expect(response.headers.has('set-cookie')).toBe(false)
}

it('rejects invalid avatar limits at startup', async () => {
  for (const [key, value] of [
    ['MAX_BYTES', '0'],
    ['MAX_PIXELS', '-1'],
    ['TIMEOUT_MS', '1.5'],
    ['TIMEOUT_MS', ''],
    ['MAX_BYTES', '9007199254740992'],
  ] as const) {
    const name = `CONDUIT_AVATAR_${key}`
    vi.stubEnv(name, value)
    try {
      await expect(import('../modules/shared/services/config')).rejects.toThrow('Invalid CONDUIT_AVATAR settings')
    } finally {
      vi.stubEnv(name, undefined)
      vi.resetModules()
    }
  }
})

it('leaves direct links alone by default and refuses server retrieval', async () => {
  const { get, call } = await site()
  expect((await call('IdentityApi.avatarResizeEnabled')).value).toBe(false)
  expect(await (await get('/')).text()).toContain(`src="${link}"`)
  await empty(await get(path), 404)
  expect(resolve).not.toHaveBeenCalled()
})

it('uses only the current picture, preserves uploads and rejects overrides', async () => {
  vi.resetModules()
  vi.stubEnv('CONDUIT_AVATAR_ORIGINS', provider)
  const { get, call, user, app, author } = await site()
  expect((await call('IdentityApi.avatarResizeEnabled')).value).toBe(true)
  expect((await call('IdentityApi.current', undefined, author)).value.image).toBe(link)
  const html = await (await get('/')).text()
  expect(html).toContain('/avatars/author?w=32')
  expect(html).toContain('/avatars/author?w=64')
  expect(html).not.toContain(`src="${link}"`)
  for (const query of ['', '?w=0', '?w=-1', '?w=1.5', '?w=1e2', '?w=9007199254740992', '?w=1&w=2', '?w=64&url=x'])
    await empty(await get(`/avatars/author${query}`), 400)
  await empty(await get('/avatars/unknown?w=64'), 404)
  const cookie = await user('local')
  await empty(await get('/avatars/local?w=64'), 404)
  const body = new FormData()
  body.set('image', new Blob([new Uint8Array(png)]), 'local.png')
  const { url } = await (
    await app.fetch(new Request(`${origin}/uploads`, { method: 'POST', headers: { origin, cookie }, body }))
  ).json()
  await call('IdentityApi.update', { image: url }, cookie)
  expect(await (await get('/profile/local')).text()).toContain(`${url}?w=200`)
  expect((await get(`${url}?w=64`)).headers.get('content-type')).toBe('image/webp')
  await empty(await get('/avatars/local?w=64'), 404)
  expect(resolve).not.toHaveBeenCalled()
  for (const reader of [author, cookie]) {
    request.mockResolvedValueOnce({
      status: 302,
      headers: { location: 'https://other.test', 'set-cookie': ['secret'] },
      body: [Buffer.from('private')],
      close() {},
    })
    await empty(await get(path, reader), 404)
  }
  expect(request).toHaveBeenCalledTimes(2)
  for (const [options] of request.mock.calls)
    expect(options.headers).toEqual({
      host: 'images.test',
      accept: 'image/png, image/jpeg, image/gif, image/webp',
      'accept-encoding': 'identity',
    })
  for (const [status, bytes] of [
    [502, Buffer.from('private')],
    [422, Buffer.alloc(2097153)],
    [422, Buffer.from('broken')],
  ] as const) {
    request.mockResolvedValueOnce({ status: status === 502 ? 500 : 200, headers: {}, body: [bytes], close() {} })
    await empty(await get(path), status)
  }
  resolve.mockImplementationOnce(async () => {
    now += 3000
    return ['8.8.8.8']
  })
  await empty(await get(path), 504)
  const small = await sharp({ create: { width: 32, height: 32, channels: 3, background: 'red' } })
    .png()
    .toBuffer()
  request.mockResolvedValueOnce({ status: 200, headers: {}, body: [small], close() {} })
  const original = await get(path)
  expect((await sharp(Buffer.from(await original.arrayBuffer())).metadata()).width).toBe(32)
  const image = await get(path)
  expect(image.status).toBe(200)
  expect(image.headers.get('cache-control')).toContain('no-store')
  expect(image.headers.get('x-content-type-options')).toBe('nosniff')
  expect(image.headers.get('content-type')).toBe('image/webp')
  expect(await sharp(Buffer.from(await image.arrayBuffer())).metadata()).toMatchObject({ width: 64, format: 'webp' })
  await call('IdentityApi.update', { image: 'https://denied.test/pic' }, author)
  const count = resolve.mock.calls.length
  await empty(await get(path), 404)
  expect(resolve).toHaveBeenCalledTimes(count)
  const { pages } = await import('../app')
  const { QueriesLive } = await import('../layers')
  const { default: services } = await import('virtual:sleek/server')
  const browser = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: origin } })
  try {
    layOutRows()
    window.scrollTo = vi.fn() as never
    vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
      const url = new URL(input, origin)
      expect(url.origin).toBe(origin)
      const headers = new Headers(init.headers)
      headers.set('origin', origin)
      return app.fetch(new Request(url, { ...init, headers }))
    })
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = await (await get('/')).text()
    const onError = vi.fn()
    const nav = await startRouter(pages, { container, layer: Layer.mergeAll(QueriesLive, services), onError })
    try {
      await flush()
      const portrait = container.querySelector('img')!
      portrait.dispatchEvent(new Event('error'))
      expect(portrait.getAttribute('src')).toBe('/avatars/author?w=32')
      const authorLink = container.querySelector<HTMLAnchorElement>('a.author')!
      expect(authorLink.textContent).toBe('author')
      authorLink.click()
      await vi.waitFor(() =>
        expect(container.querySelector('.user-img')?.getAttribute('src')).toBe('/avatars/author?w=100'),
      )
      expect(container.querySelector('img[src*="denied.test"], img[srcset*="denied.test"]')).toBeNull()
      expect(onError).not.toHaveBeenCalled()
    } finally {
      await nav.dispose()
    }
  } finally {
    vi.unstubAllGlobals()
    await browser.teardown(globalThis)
  }
})
