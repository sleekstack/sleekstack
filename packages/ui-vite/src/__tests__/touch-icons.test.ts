import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, createServer, type Plugin } from 'vite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { touchIcons } from '../index.js'

let root: string
const html = '<html><head></head><body></body></html>'
const render = vi.fn(async (svg: Uint8Array, size: number) => Buffer.from([size, ...svg]))
const inspect = vi.fn(async (bytes: Uint8Array) => {
  if (!bytes.length) throw new Error('truncated')
  return { format: 'png', width: bytes[0]!, height: bytes[0]! }
})
const options = { src: '/icon.svg', sizes: [152, 180, 152], render, inspect }
const config = () => ({ root, configFile: false, logLevel: 'silent' }) as const
const client = (...plugins: Plugin[]) => build({ ...config(), plugins })
const links = (text: string) =>
  Array.from(text.matchAll(/href="(\/_sleek\/touch-\d+-[a-f0-9]+\.png)"/g), (match) => match[1]!)

beforeEach(async () => {
  vi.clearAllMocks()
  root = await mkdtemp(join(tmpdir(), 'touch-'))
  await mkdir(join(root, 'public'))
  await writeFile(join(root, 'index.html'), html)
  await writeFile(join(root, 'public/icon.svg'), 'original')
})
afterEach(() => rm(root, { recursive: true, force: true }))

it('only renders for opted-in client builds, once per size, and verifies disk bytes', async () => {
  await client()
  const output = () => readFile(join(root, 'dist/index.html'), 'utf8')
  expect(links(await output())).toEqual([])
  await writeFile(join(root, 'server.js'), 'export default 1')
  await build({ ...config(), plugins: [touchIcons(options)], build: { ssr: 'server.js' } })
  expect(render).not.toHaveBeenCalled()
  await client(touchIcons(options))
  expect(links(await output())).toHaveLength(2)
  expect(render).toHaveBeenCalledTimes(2)
  expect(inspect).toHaveBeenCalledTimes(4)
})

it('refreshes development URLs and bytes after source edits', async () => {
  const vite = await createServer({ ...config(), plugins: [touchIcons(options)], server: { port: 0, watch: null } })
  try {
    await vite.listen()
    const base = vite.resolvedUrls!.local[0]!
    const get = async () => links(await (await fetch(base)).text())
    const first = await get()
    expect(first).toHaveLength(2)
    await writeFile(join(root, 'public/icon.svg'), 'changed')
    const next = await get()
    expect(next).toHaveLength(2)
    for (const href of next) {
      expect(first).not.toContain(href)
      const response = await fetch(new URL(href, base))
      expect(response.headers.get('content-type')).toBe('image/png')
      expect(
        Buffer.from(await response.arrayBuffer())
          .subarray(1)
          .toString(),
      ).toBe('changed')
    }
  } finally {
    await vite.close()
  }
})

it.each([[], [152, 0], [-1], [1.5], [Infinity], [NaN]].map((sizes) => ({ sizes })))(
  'rejects $sizes before rendering',
  async ({ sizes }) => {
    await expect(async () => client(touchIcons({ ...options, sizes }))).rejects.toThrow(/size/i)
    expect(render).not.toHaveBeenCalled()
  },
)

it.each(['icon.svg', '/../outside.svg', '//outside.svg', '/link.svg', '/missing.svg', '/icon.jpg'])(
  'rejects %s before rendering',
  async (src) => {
    await writeFile(join(root, 'outside.svg'), 'outside')
    await symlink(join(root, 'outside.svg'), join(root, 'public/link.svg'))
    await expect(async () => client(touchIcons({ ...options, src }))).rejects.toThrow(src)
    expect(render).not.toHaveBeenCalled()
  },
)

it.each([
  { format: 'jpeg', width: 152, height: 152 },
  { format: 'png', width: 152, height: 180 },
])('rejects $format $width x $height before linking', async (result) => {
  await expect(client(touchIcons({ ...options, inspect: async () => result }))).rejects.toThrow(/152.*icon.svg/)
})

it.each(['deleted', 'truncated', 'stale', 'wrong size'])('rejects %s output with the size and path', async (fault) => {
  const damage: Plugin = {
    name: 'damage',
    writeBundle: {
      order: 'pre',
      sequential: true,
      async handler(_, bundle) {
        const file = join(
          root,
          'dist',
          Object.keys(bundle).find((key) => key.includes('touch-180-'))!,
        )
        if (fault === 'deleted') await rm(file)
        else await writeFile(file, Buffer.from(fault === 'truncated' ? [] : [fault === 'stale' ? 180 : 152, 1]))
      },
    },
  }
  await expect(client(touchIcons(options), damage)).rejects.toThrow(/180.*touch-180-.*\.png/)
})
