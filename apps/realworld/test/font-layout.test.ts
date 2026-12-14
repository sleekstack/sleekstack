import { chromium, type Page } from 'playwright'
import { createServer } from 'vite'
import { expect, it, vi } from 'vitest'
import { german, subsets, supplied } from './font-files'

const title = `Titel: ${german}`
const description = `Text: ${german}`

const layout = (page: Page) =>
  page.evaluate(() => {
    const previews = document.querySelectorAll('.article-preview')
    const lines = ['h1', 'p'].map((selector) => {
      const range = document.createRange()
      range.selectNodeContents(previews[0]!.querySelector(selector)!)
      return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size
    })
    return { lines, top: previews[1]!.getBoundingClientRect().top }
  })

it.skipIf(!supplied)(
  'keeps German previews readable through each subset failure',
  { timeout: 120_000 },
  async (test) => {
    vi.stubEnv('CONDUIT_DB', ':memory:')
    test.onTestFinished(() => {
      vi.unstubAllEnvs()
    })
    const vite = await createServer({ logLevel: 'error', server: { port: 0, watch: null, hmr: false } })
    test.onTestFinished(() => vite.close())
    await vite.listen()
    const baseURL = vite.resolvedUrls!.local[0]!
    const browser = await chromium.launch()
    test.onTestFinished(() => browser.close())
    const api = await browser.newContext({ baseURL })
    const user = await api.request.post('/api/users', {
      data: { user: { username: 'reader', email: 'reader@x.io', password: 'secret12' } },
    })
    const { token } = (await user.json()).user
    for (const name of ['Next', title]) {
      const response = await api.request.post('/api/articles', {
        headers: { authorization: `Token ${token}` },
        data: { article: { title: name, description, body: 'Text' } },
      })
      expect(response.ok()).toBe(true)
    }
    await api.close()
    for (const failed of [undefined, ...subsets]) {
      const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 900 }, deviceScaleFactor: 1 })
      const page = await context.newPage()
      let release!: () => void
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      const requests = new Set<string>()
      await page.route('**/fonts/*.woff2', async (route) => {
        const src = new URL(route.request().url()).pathname
        if (subsets.includes(src)) {
          requests.add(src)
          await gate
          if (src === failed) return route.abort()
        }
        await route.continue()
      })
      await page.goto('/de', { waitUntil: 'domcontentloaded' })
      await page.locator('.article-preview').nth(1).waitFor()
      const fields = page.locator('.article-preview').first().locator('.preview-link h1, .preview-link p')
      expect(await fields.allTextContents()).toEqual([title, description])
      expect(await fields.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).fontWeight))).toEqual([
        '700',
        '400',
      ])
      await fields.evaluateAll((nodes) => {
        for (const node of nodes) {
          node.setAttribute('data-font-probe', '')
          node.replaceChildren(
            ...Array.from(node.textContent!, (letter) => {
              const span = document.createElement('span')
              span.textContent = letter
              return span
            }),
          )
        }
      })
      await expect.poll(() => requests.size).toBe(4)
      const session = await context.newCDPSession(page)
      await session.send('DOM.enable')
      await session.send('CSS.enable')
      const { root } = await session.send('DOM.getDocument')
      const capture = async (loaded: boolean) => {
        const state = `${failed?.split('/').pop() ?? 'success'}-${loaded ? 'after' : 'before'}`
        const faces: Record<string, string[]> = {}
        const shot = await session.send('Page.captureScreenshot')
        await test.annotate(state, 'screenshot', { body: Buffer.from(shot.data, 'base64'), contentType: 'image/png' })
        for (const [selector, weight] of [
          ['h1', 700],
          ['p', 400],
        ] as const) {
          const { nodeIds } = await session.send('DOM.querySelectorAll', {
            nodeId: root.nodeId,
            selector: `${selector}[data-font-probe] span`,
          })
          const text = selector === 'h1' ? title : description
          expect(nodeIds.length).toBeGreaterThanOrEqual(text.length)
          for (const letter of [text[0]!, ...german.split(' ')]) {
            const nodeId = nodeIds[text.indexOf(letter)]!
            const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId })
            faces[`${weight} ${letter}`] = fonts.map((font) => font.postScriptName)
            const group = german.includes(letter) ? 'de' : 'basic'
            const custom = loaded && failed !== `/fonts/source-sans-pro-${weight}-${group}.woff2`
            expect(fonts, `${state} ${weight} ${letter}`).toMatchObject([
              { glyphCount: 1, familyName: custom ? 'Source Sans Pro' : 'Arial' },
            ])
          }
        }
        const measurement = await layout(page)
        await test.annotate(`${state}: ${JSON.stringify({ faces, ...measurement })}`)
        return measurement
      }
      const before = await capture(false)
      release()
      await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      })
      const after = await capture(true)
      expect(after.lines).toEqual(before.lines)
      expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(1)
      await context.close()
    }
  },
)
