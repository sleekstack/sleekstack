import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, expect, it, vi } from 'vitest'
import { selection, snapshot } from '../export'

const origin = 'https://site.test'
const roots: string[] = []
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const fixture = () => {
  // The real path: macOS's temp folder sits under a symlink, which export refuses.
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'snapshot-')))
  roots.push(cwd)
  const client = join(cwd, 'dist/client')
  mkdirSync(join(client, 'assets'), { recursive: true })
  const out = join(cwd, 'release')
  const select = (...paths: string[]) => selection(cwd, ['--origin', origin, '--out', out, ...paths])
  const file = (name: string, body: string) => writeFileSync(join(client, name), body)
  const read = (name: string) => readFileSync(join(out, name), 'utf8')
  const asset = vi.fn(
    async (_url: string) =>
      new Response('{"icons":[{"src":"/icon.svg"}]}', { headers: { 'content-type': 'application/manifest+json' } }),
  )
  const publish = vi.fn(
    async (_paths: readonly string[], rename: () => boolean): Promise<readonly string[] | 'write-failed'> =>
      rename() ? [] : 'write-failed',
  )
  const run = (docs: Record<string, string>) =>
    snapshot(select(...Object.keys(docs)), {
      asset,
      publish,
      pages: Object.entries(docs).map(([path, body]) => ({
        path,
        status: 'prepared' as const,
        body,
        neutralPath: path,
      })),
    })
  return { cwd, select, client, out, file, read, run, asset, publish }
}
it('rejects unsafe inputs and colliding or existing destinations before staging', () => {
  const { cwd, select, out } = fixture()
  for (const p of [
    '//host',
    '/a/../b',
    '/%2e',
    '/a%2fb',
    '/a%5Cb',
    '/a#x',
    '/a//b',
    '/%252e',
    '/a?',
    '/a?token=private',
    '/a?X-Amz-Signature=private',
  ])
    expect(() => select(p)).toThrow()
  expect(() => select('/a', '/%61')).toThrow()
  expect(() => select('/a', '/a/index.html')).toThrow()
  expect(() => select()).toThrow()
  symlinkSync(cwd, out, 'dir')
  expect(() => select('/')).toThrow()
  expect(() => selection(cwd, ['--origin', origin, '--out', 'release/next', '/'])).toThrow()
})
it('closes cycles, distinguishes widths, preserves fragments and rewrites only included links', async () => {
  const { run, file, read, asset } = fixture()
  file('icon.svg', 'icon')
  file('assets/a.css', '@import "b.css";')
  file('assets/b.css', '@import url(a.css); a{background:url(../icon.svg#mark)}')
  const results = await run({
    '/': '<script src="/app.js"></script><link rel="modulepreload" href="/app.js"><link rel="stylesheet" href="/assets/a.css"><link rel="manifest" href="/manifest.webmanifest"><img srcset="/icon.svg?w=2 2x, /icon.svg?w=3 3x"><a href="/de#x">de</a><a href="/other">outside</a><img src="https://remote.test/pic">',
    '/de': '<link rel="stylesheet" href="/assets/b.css">',
  })
  expect(results[0]).toMatchObject({ status: 'complete', file: 'index.html' })
  expect(results[0]?.assets).toHaveLength(6)
  expect(results[1]?.assets).toHaveLength(3)
  expect(asset).toHaveBeenCalledOnce()
  expect(read('index.html')).toContain('/de/#x')
  expect(read('index.html')).toContain('href="/other"')
  expect(read('index.html')).toContain('https://remote.test/pic')
  expect(read('index.html')).not.toMatch(/app.js|modulepreload/)
  expect(results[0]!.assets!.map(read).join('')).toContain('#mark')
})
it('prunes shared broken dependencies and orphan files', async () => {
  const { run, file, out } = fixture()
  file('assets/a.css', 'a{background:url(missing.png)}')
  const broken = '<link rel="stylesheet" href="/assets/a.css">'
  expect(await run({ '/': broken, '/de': broken, '/ok': 'ok' })).toMatchObject([
    { reason: 'missing-asset' },
    { reason: 'missing-asset' },
    { status: 'complete' },
  ])
  expect(readdirSync(out)).toEqual(['ok'])
})
it.each([
  '/draft-covers/1',
  '/draft-covers/1?w=10',
  '/storage/private.png',
  '/assets/a.css.map',
  '/.env',
  '/server/index.js',
  '/assets/a.png?signature=secret',
  '/assets/link.png',
])('denies nested %s before app reads', async (src) => {
  const { run, file, asset, out, client } = fixture()
  symlinkSync(import.meta.filename, join(client, 'assets/link.png'))
  file('assets/a.css', `a{background:url(${src})}`)
  expect(await run({ '/': '<link rel="stylesheet" href="/assets/a.css">' })).toEqual([
    { path: '/', status: 'incomplete', reason: 'private' },
  ])
  expect(asset).not.toHaveBeenCalled()
  expect(existsSync(out)).toBe(false)
})
it.each([
  new Response(null, { status: 302 }),
  new Response('secret', { headers: { 'set-cookie': 'sid=x' } }),
  new Response('secret', { headers: { 'cache-control': 'private' } }),
])('rejects non-public responses', async (response) => {
  const { run, asset, out } = fixture()
  asset.mockResolvedValue(response)
  expect(await run({ '/': '<link rel="manifest" href="/manifest.webmanifest">' })).toMatchObject([
    { status: 'incomplete' },
  ])
  expect(existsSync(out)).toBe(false)
})
it('keeps only inert loader transfer and handles nested build folders', async () => {
  const { run, client, file, read } = fixture()
  mkdirSync(join(client, 'assets/images'))
  file('assets/images/bg.png', 'picture')
  file('assets/theme.css', 'main{background:url(images/bg.png)}')
  const [result] = await run({
    '/': '<style>@import "/assets/theme.css";</style><script type="application/json" data-sleek-hydrate>{"v":1,"transfer":{"loaders":{"feed":[]},"extra":"unrelated"}}</script>',
  })
  expect(result).toMatchObject({ status: 'complete' })
  expect(read('index.html')).toContain('"feed":[]')
  expect(read('index.html')).not.toContain('unrelated')
})
it('rejects a required manifest icon that uses a signed URL without disclosing it', async () => {
  const { run, asset, out } = fixture()
  asset.mockResolvedValue(
    new Response('{"icons":[{"src":"/icon.svg?signature=secret"}]}', {
      headers: { 'content-type': 'application/manifest+json' },
    }),
  )
  expect(await run({ '/': '<link rel="manifest" href="/manifest.webmanifest">' })).toEqual([
    { path: '/', status: 'incomplete', reason: 'private' },
  ])
  expect(existsSync(out)).toBe(false)
})
it('does not replace a destination created during staging', async () => {
  const { run, publish, cwd, out } = fixture()
  publish.mockImplementation(async (_, rename) => {
    const stage = readdirSync(cwd).find((f) => f.startsWith('.snapshot-'))!
    expect(readFileSync(join(cwd, stage, 'index.html'), 'utf8')).toContain('home')
    mkdirSync(out)
    return rename() ? [] : 'write-failed'
  })
  expect(await run({ '/': 'home' })).toEqual([{ path: '/', status: 'incomplete', reason: 'write-failed' }])
  expect(readdirSync(out)).toEqual([])
  expect(readdirSync(cwd).sort()).toEqual(['dist', 'release'])
})
it('discards the entire staged tree on conflict', async () => {
  const { run, publish, cwd } = fixture()
  publish.mockResolvedValue(['page:/'])
  expect(await run({ '/': 'home', '/tag': 'feed' })).toEqual([
    { path: '/', status: 'incomplete', reason: 'invalidated' },
    { path: '/tag', status: 'incomplete', reason: 'batch-aborted' },
  ])
  expect(readdirSync(cwd)).toEqual(['dist'])
})
