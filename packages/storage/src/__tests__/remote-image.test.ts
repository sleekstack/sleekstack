import { Effect } from 'effect'
import sharp from 'sharp'
import { afterEach, expect, it, vi } from 'vitest'
import { remoteImageIO, remoteImagePolicy, resizeRemoteImage, type RemoteImageIO } from '../index'

const origin = 'https://images.test'
const source = `${origin}/portrait?version=1`
const raster = (width = 512, height = 32) =>
  sharp({ create: { width, height, channels: 3, background: 'red' } })
    .png()
    .toBuffer()
const fixture = async () => {
  const bytes = await raster()
  let time = 0
  const resolve = vi.fn<RemoteImageIO['resolve']>(async () => ['8.8.8.8'])
  const request = vi.fn<RemoteImageIO['request']>(async () => ({ status: 200, headers: {}, body: [bytes], close() {} }))
  const decode = vi.fn<RemoteImageIO['decode']>((data, width) =>
    sharp(data).resize({ width, withoutEnlargement: true }).webp().toBuffer(),
  )
  const io = { resolve, request, decode, now: () => time }
  const run = (url = source, width = 50, origins = [origin]) =>
    Effect.runPromise(resizeRemoteImage(url, width, remoteImagePolicy({ origins }), io))
  return {
    resolve,
    request,
    decode,
    io,
    run,
    advance: (ms: number) => {
      time += ms
    },
  }
}
afterEach(() => vi.useRealTimers())

it('requires an exact origin before resolution and rounds up without enlargement', async () => {
  const { run, resolve, request } = await fixture()
  for (const bad of [
    'https://bad..test',
    'https://bad_host.test',
    'https://images.test:0',
    'http://images.test',
    'https://*.test',
    `${origin}/a`,
    `${origin}/..`,
    `${origin}?`,
    `${origin}#`,
    'https://a@images.test',
  ])
    expect(() => remoteImagePolicy({ origins: [bad] })).toThrow()
  for (const bad of [
    'http://images.test',
    'https://sub.images.test',
    `${origin}:8443`,
    `${source}#`,
    'https://@images.test',
    '/uploads/a',
    'https:/images.test',
    `${origin}/\na`,
  ])
    await expect(run(bad)).rejects.toMatchObject({ _tag: 'RemoteDenied' })
  await expect(run(source, 64, [])).rejects.toMatchObject({ _tag: 'RemoteDenied' })
  expect(resolve).not.toHaveBeenCalled()
  expect(request).not.toHaveBeenCalled()
  expect(await sharp(await run('https://IMAGES.test:443/a')).metadata()).toMatchObject({ width: 64, format: 'webp' })
  request.mockResolvedValueOnce({ status: 200, headers: {}, body: [await raster(32)], close() {} })
  expect((await sharp(await run()).metadata()).width).toBe(32)
})

const redirect = (location: string, received = 0) => ({
  status: 302,
  headers: { location },
  body: [],
  received,
  close: vi.fn(),
})
it('rejects unsafe literals, empty, mixed and changed answers before dialing', async () => {
  const { run, resolve, request } = await fixture()
  for (const ip of [
    '127.0.0.1',
    '10.0.0.1',
    '192.0.2.1',
    '169.254.169.254',
    '100.64.0.1',
    '224.0.0.1',
    '::1',
    '::ffff:8.8.8.8',
    '64:ff9b::808:808',
    '2001:db8::1',
    '2002::1',
    'fc00::1',
    'fe80::1',
    '3fff::1',
  ]) {
    const literal = `https://${ip.includes(':') ? `[${ip}]` : ip}`
    await expect(run(literal, 64, [literal])).rejects.toMatchObject({ _tag: 'RemoteDenied' })
    resolve.mockResolvedValueOnce(['8.8.8.8', ip])
    await expect(run()).rejects.toMatchObject({ _tag: 'RemoteDenied' })
  }
  resolve.mockResolvedValueOnce([])
  await expect(run()).rejects.toMatchObject({ _tag: 'RemoteDenied' })
  expect(request).not.toHaveBeenCalled()
  resolve.mockResolvedValueOnce(['2606:4700:4700::1111']).mockResolvedValueOnce(['::1'])
  request.mockResolvedValueOnce(redirect('/changed'))
  await expect(run()).rejects.toMatchObject({ _tag: 'RemoteDenied' })
  expect(request).toHaveBeenCalledTimes(1)
  expect(request.mock.calls[0]![0]).toMatchObject({
    hostname: '2606:4700:4700::1111',
    servername: 'images.test',
    agent: false,
    rejectUnauthorized: true,
    headers: { host: 'images.test' },
    path: '/portrait?version=1',
  })
})

it('rechecks relative redirects, stops loops, invalid targets and the fourth redirect', async () => {
  const { run, request, resolve } = await fixture()
  for (const location of [
    source,
    'http://images.test/a',
    'https://other.test',
    '//user@images.test/path',
    '/bad#fragment',
    '\\\\images.test/a',
  ]) {
    request.mockClear().mockResolvedValueOnce(redirect(location))
    await expect(run()).rejects.toMatchObject({ _tag: 'RemoteDenied' })
    expect(request).toHaveBeenCalledTimes(1)
  }
  request.mockClear().mockResolvedValueOnce(redirect('next'))
  resolve.mockClear()
  await run()
  expect(resolve).toHaveBeenCalledTimes(2)
  expect(request.mock.calls[1]![0].path).toBe('/next')
  request.mockClear()
  for (let n = 0; n < 4; n++) request.mockResolvedValueOnce(redirect(`/${n}`))
  await expect(run()).rejects.toMatchObject({ _tag: 'RemoteDenied' })
  expect(request).toHaveBeenCalledTimes(4)
})

it('charges received redirect bytes and time against the same attempt', async () => {
  const { run, request, decode, advance } = await fixture()
  const first = redirect('/next', 2097150)
  request
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ status: 200, headers: {}, body: [Buffer.alloc(2), Buffer.alloc(1)], close() {} })
  await expect(run()).rejects.toMatchObject({ _tag: 'RemoteLimit', deadline: false })
  expect(first.close).toHaveBeenCalledOnce()
  expect(decode).not.toHaveBeenCalled()
  request.mockClear().mockResolvedValueOnce(redirect('/next', 2097152))
  await expect(run()).rejects.toMatchObject({ _tag: 'RemoteLimit' })
  expect(request).toHaveBeenCalledTimes(1)
  request
    .mockClear()
    .mockImplementationOnce(async () => {
      advance(2000)
      return redirect('/a')
    })
    .mockImplementationOnce(async () => {
      advance(1000)
      return redirect('/b')
    })
  await expect(run()).rejects.toMatchObject({ _tag: 'RemoteLimit', deadline: true })
  expect(request).toHaveBeenCalledTimes(2)
  expect(request.mock.calls[0]![1].aborted).toBe(true)
})

it('bounds streamed bytes with missing or false lengths and rejects incomplete or encoded bodies', async () => {
  const { request, run, decode } = await fixture()
  decode.mockResolvedValue(Buffer.from('complete'))
  for (const headers of [{}, { 'content-length': '1' }]) {
    request.mockResolvedValueOnce({ status: 200, headers, body: [Buffer.alloc(2097152), Buffer.alloc(1)], close() {} })
    await expect(run()).rejects.toMatchObject({ _tag: 'RemoteLimit' })
  }
  for (const headers of [{ 'content-length': '2097153' }, { 'content-length': '3' }, { 'content-encoding': 'gzip' }]) {
    request.mockResolvedValueOnce({ status: 200, headers, body: [Buffer.alloc(2)], close() {} })
    await expect(run()).rejects.toMatchObject({
      _tag: headers['content-length'] === '2097153' ? 'RemoteLimit' : 'RemoteInvalid',
    })
  }
  expect(decode).not.toHaveBeenCalled()
  request.mockResolvedValueOnce({
    status: 200,
    headers: { 'content-length': '2097152' },
    body: [Buffer.alloc(2097152)],
    close() {},
  })
  await run()
  expect(decode).toHaveBeenCalledOnce()
})

it.each(['resolve', 'request', 'decode'] as const)(
  'cancels stalled %s at the deadline and releases the next request',
  async (stage) => {
    const { io, run, advance } = await fixture()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let aborted = false
    const stall = (signal: AbortSignal) =>
      new Promise<never>((_, reject) =>
        signal.addEventListener('abort', () => {
          aborted = true
          reject(new Error())
        }),
      )
    if (stage === 'decode') io.decode.mockImplementationOnce((_, _w, _p, s) => stall(s))
    else if (stage === 'request') io.request.mockImplementationOnce((_, s) => stall(s))
    else io.resolve.mockImplementationOnce((_, s) => stall(s))
    const result = expect(run()).rejects.toMatchObject({ _tag: 'RemoteLimit', deadline: true })
    await vi.advanceTimersByTimeAsync(2999)
    expect(aborted).toBe(false)
    advance(3000)
    await vi.advanceTimersByTimeAsync(1)
    await result
    expect(aborted).toBe(true)
    vi.useRealTimers()
    await run()
  },
)

it('decodes only single-frame raster images within the pixel ceiling', async () => {
  const { request, run, io } = await fixture()
  io.decode.mockImplementation(remoteImageIO.decode)
  const animated = await sharp(Buffer.from([255, 0, 0, 0, 0, 255]), {
    raw: { width: 1, height: 2, pageHeight: 1, channels: 3 },
  })
    .gif()
    .toBuffer()
  for (const data of [
    await raster(2001, 2000),
    animated,
    Buffer.from('not an image'),
    Buffer.from('<svg width="1" height="1"/>'),
  ]) {
    request.mockResolvedValueOnce({ status: 200, headers: {}, body: [data], close() {} })
    await expect(run()).rejects.toMatchObject({ _tag: 'RemoteInvalid' })
  }
  const exact = Buffer.alloc(2097152)
  ;(await raster(2000, 2000)).copy(exact)
  request.mockResolvedValueOnce({ status: 200, headers: {}, body: [exact], close() {} })
  expect(await sharp(await run()).metadata()).toMatchObject({ width: 64, format: 'webp' })
})

it('cancels the body on reader disconnect before decoding', async () => {
  const { request, io, decode } = await fixture()
  const reader = new AbortController()
  const close = vi.fn()
  request.mockImplementationOnce(async (_, signal) => ({
    status: 200,
    headers: {},
    close,
    body: (async function* () {
      yield Buffer.alloc(1)
      reader.abort()
      if (!signal.aborted) yield Buffer.alloc(1)
    })(),
  }))
  await expect(
    Effect.runPromise(resizeRemoteImage(source, 64, remoteImagePolicy({ origins: [origin] }), io, reader.signal)),
  ).rejects.toBeDefined()
  expect(close).toHaveBeenCalledOnce()
  expect(decode).not.toHaveBeenCalled()
})

it('refuses a third child and reaps interrupted decodes before reuse', async () => {
  const controller = new AbortController()
  const bytes = await raster(32)
  const decode = () => remoteImageIO.decode(bytes, 64, 4000000, controller.signal)
  const children = Promise.allSettled([decode(), decode()])
  await expect(decode()).rejects.toMatchObject({ _tag: 'RemoteUnavailable' })
  controller.abort()
  expect((await children).map((r) => r.status)).toEqual(['rejected', 'rejected'])
  expect(
    (await sharp(await remoteImageIO.decode(bytes, 64, 4000000, new AbortController().signal)).metadata()).width,
  ).toBe(32)
})
