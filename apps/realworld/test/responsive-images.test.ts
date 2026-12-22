import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { afterAll, expect, it, vi } from 'vitest'

vi.mock('../modules/shared/services/storage.layer', async () => ({
  default: (await import('@sleekstack/storage')).memoryStorage(),
}))
vi.stubEnv('CONDUIT_DB', ':memory:')
vi.stubEnv('SLEEK_JOBS_WORKER', 'false')
afterAll(() => vi.unstubAllEnvs())
const { app } = await import('../server')
const origin = 'http://conduit.test'
const get = (path: string, cookie = '') => app.fetch(new Request(origin + path, { headers: { cookie } }))
const rpc = async (id: string, input: unknown, cookie = '') => {
  const response = await app.fetch(
    new Request(`${origin}/_sleek/fn/${id}`, {
      method: 'POST',
      headers: { origin, cookie },
      body: input instanceof FormData ? input : JSON.stringify(input),
    }),
  )
  const result = await response.json()
  expect(result._tag, JSON.stringify(result)).toBe('Success')
  return { value: result.value, cookie: response.headers.getSetCookie()[0]?.split(';')[0] ?? cookie }
}
const raster = (background: string, width = 1600, height = 800) =>
  sharp({ create: { width, height, channels: 3, background } })
const png = (color: string, width = 1600, height = 800) => raster(color, width, height).png().toBuffer()
const register = async (username: string) =>
  (await rpc('IdentityApi.register', { username, email: `${username}@x.io`, password: 'secret1' })).cookie
const setup = async (slug: string) => {
  let writer = await register(slug)
  const settings = new FormData()
  for (const [k, v] of Object.entries({ username: slug, email: `${slug}@x.io`, password: '', bio: '' }))
    settings.set(k, v)
  settings.set('image', new Blob([new Uint8Array(await png('lime', 128, 128))]), 'portrait.png')
  writer = (await rpc('IdentityApi.settings', settings, writer)).cookie
  const edit = async (id: string, input: unknown) => (await rpc(id, input, writer)).value
  const article = { title: slug, description: 'd', body: 'Article text', tagList: [] }
  await edit('ArticlesApi.create', article)
  const draft = () => edit('DraftsApi.get', { target: slug })
  const stage = async (data: Buffer) => {
    const { target, articleId, revision } = await draft()
    const form = new FormData()
    for (const [k, v] of Object.entries({ target, articleId, revision })) form.set(k, v)
    form.set('cover', new Blob([new Uint8Array(data)]), 'cover.png')
    return edit('DraftsApi.replaceCover', form)
  }
  const publish = (editor: unknown) => edit('ArticlesApi.update', { slug, article, editor })
  const page = async (cookie = '') => (await get(`/article/${slug}`, cookie)).text()
  return { stage, publish, page, writer, draft, edit }
}

it('offers only oriented widths and keeps linked avatars unmodified', async () => {
  const { stage, publish, page, edit } = await setup('oriented')
  expect(await page()).not.toContain('<picture')
  const rotated = await raster('blue', 175, 350).withMetadata({ orientation: 6 }).jpeg().toBuffer()
  const article = await publish(await stage(rotated))
  expect(article.coverDimensions).toEqual({ width: 350, height: 175 })
  const html = await page()
  expect(html).toContain('<picture>')
  expect(html.match(/sizes="\(max-width: 382px\) calc\(100vw - 32px\), 350px"/g)).toHaveLength(2)
  for (const f of ['avif', 'webp']) {
    const url = `${article.coverUrl}?w=350&format=${f}`
    expect(html).toContain(`srcset="${url.replace('&', '&amp;')} 350w"`)
    expect(await sharp(Buffer.from(await (await get(url)).arrayBuffer())).metadata()).toMatchObject({
      width: 350,
      height: 175,
    })
  }
  await edit('IdentityApi.update', { image: 'https://example.org/avatar.png' })
  const linked = (await page()).match(/<img [^>]*src="https:\/\/example.org\/avatar.png"[^>]*>/)?.[0]
  expect(linked).toBeDefined()
  expect(linked).not.toContain('srcset')
})

const variants = [400, 800].flatMap((width) =>
  ['avif', 'webp'].map((format) => ({ width, format, query: `?w=${width}&format=${format}` })),
)
const checkPixels = async (res: Response, width: number, channel: number) => {
  const image = sharp(Buffer.from(await res.arrayBuffer()))
  expect((await image.metadata()).width).toBe(width)
  const pixel = await image.resize(1, 1).raw().toBuffer()
  expect(pixel[channel]).toBeGreaterThan(240)
  expect(pixel[(channel + 1) % 3]).toBeLessThan(15)
}

it('isolates published copies, pending changes and retired keys for all readers', async () => {
  const { stage, publish, page, writer, draft, edit } = await setup('copies')
  const reader = await register('second')
  const blue = (await publish(await stage(await png('blue')))).coverUrl
  const check = async (src: string, channel: number, cookie: string) => {
    for (const { width, format, query } of variants) {
      const res = await get(src + query, cookie)
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(res.headers.get('content-security-policy')).toContain('sandbox')
      expect(res.headers.get('content-type')).toBe(`image/${format}`)
      await checkPixels(res, width, channel)
    }
  }
  const webp = vi.spyOn(sharp.prototype, 'webp')
  const avif = vi.spyOn(sharp.prototype, 'avif')
  try {
    await check(blue, 2, reader)
    await check(blue, 2, '')
    expect(webp).toHaveBeenCalledTimes(2)
    expect(avif).toHaveBeenCalledTimes(2)
  } finally {
    webp.mockRestore()
    avif.mockRestore()
  }
  const redData = await png('red')
  const broken = await stage(redData.subarray(0, 40))
  const failure = await app.fetch(
    new Request(origin + '/_sleek/fn/ArticlesApi.update', {
      method: 'POST',
      headers: { origin, cookie: writer },
      body: JSON.stringify({ slug: 'copies', article: { body: 'Changed' }, editor: broken }),
    }),
  )
  expect(await failure.json()).toMatchObject({ _tag: 'Failure' })
  const pending = await stage(redData)
  const preview = pending.cover.previewUrl
  const id = preview.split('/').pop()
  const suffixes = ['', ...variants.map((v) => v.query)]
  for (const suffix of suffixes) {
    const res = await get(preview + suffix, writer)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    for (const cookie of [reader, ''])
      for (const path of [preview, `/covers/${id}`, `/uploads/article-images/${id}`])
        expect((await get(path + suffix, cookie)).status).toBe(404)
  }
  for (const cookie of [reader, '']) {
    const body = await page(cookie)
    expect(body).toContain(blue)
    expect(body).not.toContain(id)
    await check(blue, 2, cookie)
    for (const { width, format } of variants)
      expect((await get(`/uploads/_sized/${width}/article-images/${id}.${format}`, cookie)).status).toBe(404)
  }
  const retired = async (src: string) => {
    for (const cookie of [writer, reader, ''])
      for (const suffix of suffixes) {
        const res = await get(src + suffix, cookie)
        expect(res.status).toBe(404)
        expect(await res.text()).toBe('')
      }
  }
  const red = (await publish(pending)).coverUrl
  await retired(blue)
  await retired(preview)
  await check(red, 0, reader)
  await check(red, 0, '')
  await publish(await edit('DraftsApi.removeCover', await draft()))
  await retired(red)
  for (const cookie of [reader, ''])
    for (const density of [1, 2]) {
      const body = await page(cookie)
      expect(body).toContain('Article text')
      expect(body).not.toMatch(/<picture|\/covers\//)
      const sources = body.match(/<div class="article-meta">.*?srcset="([^"]+)"/)?.[1]
      expect(sources).toMatch(/^\/uploads\/avatars\/\S+\?w=32 1x, \/uploads\/avatars\/\S+\?w=64 2x$/)
      await checkPixels(await get(sources!.split(', ')[density - 1]!.split(' ')[0]!, cookie), density * 32, 1)
    }
  const last = (await publish(await stage(redData))).coverUrl
  await check(last, 0, reader)
  await edit('ArticlesApi.delete', { slug: 'copies' })
  await retired(last)
}, 30000)

it('does not release a resize after the publication was deleted', async () => {
  const { stage, publish, edit } = await setup('retirement')
  const { coverUrl } = await publish(await stage(await png('blue')))
  let release!: () => void
  const resume = new Promise<void>((resolve) => {
    release = resolve
  })
  const toBuffer = sharp.prototype.toBuffer
  const paused = vi.spyOn(sharp.prototype, 'toBuffer').mockImplementationOnce(async function (
    this: ReturnType<typeof sharp>,
  ) {
    await resume
    return toBuffer.call(this)
  })
  try {
    const serving = get(coverUrl + '?w=400&format=avif')
    await vi.waitFor(() => expect(paused).toHaveBeenCalled())
    const deletion = edit('ArticlesApi.delete', { slug: 'retirement' })
    await vi.waitFor(async () => expect((await get(coverUrl)).status).toBe(404))
    release()
    await deletion
    const res = await serving
    expect(res.status).toBe(404)
    expect(await res.text()).toBe('')
  } finally {
    release()
    paused.mockRestore()
  }
})

const browserTest = it.skipIf(!existsSync(chromium.executablePath()))
browserTest(
  'selects only the author portrait at both densities after removal for a reader and a visitor',
  async () => {
    const { stage, publish, page, edit, draft } = await setup('uncovered')
    const reader = await register('member')
    await publish(await stage(await png('blue')))
    await publish(await edit('DraftsApi.removeCover', await draft()))
    const browser = await chromium.launch()
    try {
      for (const cookie of [reader, ''])
        for (const density of [1, 2]) {
          const tab = await browser.newPage({ deviceScaleFactor: density })
          const requests: string[] = []
          const html = await page(cookie)
          await tab.route('**/*', async (route) => {
            if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: html })
            const url = new URL(route.request().url())
            requests.push(url.href)
            const res = await get(url.pathname + url.search, cookie)
            await route.fulfill({
              body: Buffer.from(await res.arrayBuffer()),
              contentType: res.headers.get('content-type') ?? 'text/plain',
            })
          })
          await tab.goto(origin + '/article/uncovered')
          const avatar = tab.locator('.article-meta img')
          await avatar.evaluate((el: HTMLImageElement) => el.decode(), undefined, { timeout: 3000 })
          const src = await avatar.evaluate((el: HTMLImageElement) => el.currentSrc)
          expect(src).toContain(`?w=${density * 32}`)
          expect(requests).toEqual([src])
          expect(await avatar.isVisible()).toBe(true)
          expect(await tab.locator('picture').count()).toBe(0)
          expect(await tab.locator('.article-content').innerText()).toContain('Article text')
          await tab.close()
        }
    } finally {
      await browser.close()
    }
  },
  30000,
)

browserTest(
  'loads one correctly sized cover per cold browser context',
  async () => {
    const { stage, publish, page } = await setup('screens')
    await publish(await stage(await png('blue')))
    const html = await page()
    const browser = await chromium.launch()
    try {
      for (const format of ['avif', 'webp'])
        for (const width of [400, 800]) {
          const tab = await browser.newPage({ viewport: { width: width + 32, height: 900 }, deviceScaleFactor: 1 })
          if (format === 'webp')
            await (
              await tab.context().newCDPSession(tab)
            ).send('Emulation.setDisabledImageTypes', { imageTypes: ['avif'] })
          const requests: string[] = []
          const errors: string[] = []
          tab.on('pageerror', (error) => errors.push(error.message))
          await tab.route('**/*', async (route) => {
            const url = new URL(route.request().url())
            if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: html })
            if (!url.pathname.startsWith('/covers/')) return route.fulfill({ status: 204 })
            requests.push(url.href)
            const res = await get(url.pathname + url.search)
            const body = Buffer.from(await res.arrayBuffer())
            expect(await sharp(body).metadata()).toMatchObject({
              width,
              height: width / 2,
              format: format === 'avif' ? 'heif' : 'webp',
            })
            await route.fulfill({ body, contentType: res.headers.get('content-type')! })
          })
          await tab.goto(origin + '/article/screens')
          const img = tab.locator('picture img')
          await img.evaluate((el: HTMLImageElement) => el.decode(), undefined, { timeout: 3000 })
          expect(requests).toEqual([await img.evaluate((el: HTMLImageElement) => el.currentSrc)])
          expect(requests[0]).toContain(`?w=${width}&format=${format}`)
          expect(await img.boundingBox()).toMatchObject({ width, height: width / 2, x: 16 })
          expect(errors).toEqual([])
          await tab.close()
        }
    } finally {
      await browser.close()
    }
  },
  30000,
)
