import * as fs from 'node:fs'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import * as os from 'node:os'
import * as path from 'node:path'
import { router, routes } from '@sleekstack/router'
import { el, Head } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect } from 'effect'
import { afterAll, expect, it, vi } from 'vitest'
import { serve, type ServeOptions } from '../node'
import { start } from '../start'

// `start` loads its discovered app on the first request: an empty one here.
vi.mock('../discovered', () => ({ default: { controllers: [] } }))

const client = fs.mkdtempSync(path.join(os.tmpdir(), 'start-node-'))
fs.mkdirSync(path.join(client, 'assets'))
fs.writeFileSync(
  path.join(client, 'index.html'),
  '<!doctype html><html lang="en"><head><title>App</title></head><body><div id="app"></div><script src="/assets/a.js"></script></body></html>',
)
fs.writeFileSync(path.join(client, 'assets/a.js'), 'console.log(1)')
fs.writeFileSync(path.join(client, 'robots.txt'), 'User-agent: *')

const app = start({
  router: router({
    table: routes({ home: '/', de: '/de' }),
    pages: {
      home: { render: () => Effect.succeed(el('p', {}, 'home')) },
      de: {
        render: () =>
          jsx('div', {
            children: [jsx(Head, { children: jsx('title', { children: 'Hallo' }) }), jsx('p', { children: 'hallo' })],
          }),
      },
    },
    notFound: () => Effect.succeed(el('p', {}, 'missing')),
  }),
  middleware: (request) => {
    if (request.method === 'POST') return Effect.succeed(new Response(request.url))
    return Effect.succeed(
      new URL(request.url).pathname === '/de' ? { headers: { 'content-language': 'de' } } : undefined,
    )
  },
})
const server = serve(app, { client, port: 0 })
await new Promise((resolve) => server.once('listening', resolve))
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
afterAll(() => {
  server.close()
  fs.rmSync(client, { recursive: true, force: true })
})

it('serves the pages inside the built index.html, with their head tags and language', async () => {
  const home = await fetch(`${base}/`)
  expect(await home.text()).toBe(
    '<!doctype html><html lang="en"><head><title>App</title></head><body><div id="app"><p>home</p></div><script src="/assets/a.js"></script></body></html>',
  )
  const de = await fetch(`${base}/de`)
  const html = await de.text()
  expect([de.headers.has('x-sleek-head'), html]).toEqual([
    false,
    expect.stringMatching(/^<!doctype html><html lang="de"><head><title>Hallo<\/title><\/head>.*<p>hallo<\/p>/),
  ])
})

it('serves the client files, hashed assets cached for a year, never the template or a file outside', async () => {
  const asset = await fetch(`${base}/assets/a.js`)
  expect([asset.headers.get('cache-control'), asset.headers.get('content-type'), await asset.text()]).toEqual([
    'public, max-age=31536000, immutable',
    'text/javascript; charset=utf-8',
    'console.log(1)',
  ])
  expect((await fetch(`${base}/robots.txt`)).headers.get('cache-control')).toBe('no-cache')
  expect((await fetch(`${base}/index.html`)).status).toBe(404)
  expect((await fetch(`${base}/%2e%2e/package.json`)).status).toBe(404)
})

const publicOrigin = 'https://app.example:8443'
const post = (base: string, origin: string, headers = {}) =>
  fetch(`${base}/write?q=1`, { method: 'POST', headers: { origin, ...headers } })

it('uses the direct HTTP origin by default and ignores proxy origin headers', async () => {
  expect(await (await post(base, base)).text()).toBe(`${base}/write?q=1`)
  expect(
    (await post(base, publicOrigin, { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'app.example:8443' })).status,
  ).toBe(403)
})

it('uses the configured HTTPS origin without trusting proxy headers or bypassing cross-site checks', async () => {
  const options = { client, port: 0, host: '127.0.0.1', publicOrigin: `${publicOrigin}/` } satisfies ServeOptions
  const proxy = serve(app, options)
  await new Promise((resolve) => proxy.once('listening', resolve))
  const backend = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`
  try {
    const forwarded = {
      forwarded: 'proto=https;host=other.example',
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'other.example',
    }
    expect(await (await post(backend, publicOrigin, forwarded)).text()).toBe(`${publicOrigin}/write?q=1`)
    expect((await post(backend, 'https://other.example', forwarded)).status).toBe(403)
    expect((await post(backend, publicOrigin, { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    const status = await new Promise((resolve, reject) => {
      request(backend, { method: 'POST', path: 'https://other.example/write' }, (response) => {
        response.resume()
        resolve(response.statusCode)
      })
        .on('error', reject)
        .end()
    })
    expect(status).toBe(400)
  } finally {
    proxy.close()
  }
})

it.each([
  '',
  'app.example',
  'ftp://app.example',
  'https://user@app.example',
  'https://app.example/path',
  'https://app.example?query',
  'https://app.example#hash',
])('rejects invalid public origin %j before listening', (publicOrigin) => {
  const options = { client, port: 0, publicOrigin } satisfies ServeOptions
  expect(() => serve(app, options)).toThrow('publicOrigin must be an HTTP(S) origin')
})
