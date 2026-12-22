import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { deliver } from '../index'

const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', ...headers } })
const get = (headers: Record<string, string> = {}) => new Request('http://x.test/api', { headers })
const big = { items: Array.from({ length: 200 }, (_, i) => `item ${i}`) }

describe('deliver', () => {
  it('names a JSON answer with an ETag and answers 304 when the client already has it', async () => {
    const first = await deliver(get(), json(big, { 'cache-control': 'private, no-store' }))
    const etag = first.headers.get('etag')!
    expect(etag).toMatch(/^W\/".+"$/)
    expect(await first.json()).toEqual(big)
    const again = await deliver(get({ 'if-none-match': etag }), json(big, { 'cache-control': 'private, no-store' }))
    expect([again.status, again.headers.get('etag'), again.headers.get('cache-control'), await again.text()]).toEqual([
      304,
      etag,
      'private, no-store',
      '',
    ])
    expect((await deliver(get({ 'if-none-match': '"other"' }), json(big))).status).toBe(200)
    expect((await deliver(get(), json({ other: true }))).headers.get('etag')).not.toBe(etag)
  })

  it('sends a large compressible answer with gzip only when the client accepts it', async () => {
    const zipped = await deliver(get({ 'accept-encoding': 'gzip, br' }), json(big))
    expect([zipped.headers.get('content-encoding'), zipped.headers.get('vary')]).toEqual(['gzip', 'Accept-Encoding'])
    expect(JSON.parse(gunzipSync(Buffer.from(await zipped.arrayBuffer())).toString())).toEqual(big)
    expect((await deliver(get(), json(big))).headers.get('content-encoding')).toBeNull()
    expect(
      (await deliver(get({ 'accept-encoding': 'gzip' }), json({ a: 1 }))).headers.get('content-encoding'),
    ).toBeNull()
    const png = new Response(new Uint8Array(4096), { headers: { 'content-type': 'image/png' } })
    expect((await deliver(get({ 'accept-encoding': 'gzip' }), png)).headers.get('content-encoding')).toBeNull()
    const events = new Response('data: 1\n\n'.repeat(300), { headers: { 'content-type': 'text/event-stream' } })
    expect((await deliver(get({ 'accept-encoding': 'gzip' }), events)).headers.get('content-encoding')).toBeNull()
    const html = new Response('<p>x</p>'.repeat(300), { headers: { 'content-type': 'text/html' } })
    const page = await deliver(get({ 'accept-encoding': 'gzip' }), html)
    expect([page.headers.get('content-encoding'), page.headers.get('etag')]).toEqual(['gzip', null])
  })

  it('leaves writes, failures and turned-off options alone', async () => {
    const post = new Request('http://x.test/api', { method: 'POST', headers: { 'accept-encoding': 'gzip' } })
    expect((await deliver(post, json(big))).headers.get('etag')).toBeNull()
    const missing = new Response(JSON.stringify(big), { status: 404, headers: { 'content-type': 'application/json' } })
    expect((await deliver(get({ 'accept-encoding': 'gzip' }), missing)).headers.get('content-encoding')).toBeNull()
    const off = await deliver(get({ 'accept-encoding': 'gzip' }), json(big), { etag: false, compress: false })
    expect([off.headers.get('etag'), off.headers.get('content-encoding')]).toEqual([null, null])
  })
})
