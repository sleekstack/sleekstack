// The self-hosted fonts through the app's own Vite config: the document preloads the faces seen first and links the
// fonts stylesheet after the template's, which the dev server serves with every face and each family's fallback.
import { readFile } from 'node:fs/promises'
import { createServer as listen } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { createServer } from 'vite'
import { afterAll, describe, expect, it } from 'vitest'

const root = path.join(import.meta.dirname, '..')
const vite = await createServer({
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
})
const http = listen(vite.middlewares).listen(0)
const origin = `http://localhost:${(http.address() as AddressInfo).port}`
afterAll(async () => {
  http.close()
  await vite.close()
})

describe('fonts', () => {
  it('the document preloads the brand and body faces and links the fonts after the template stylesheets', async () => {
    const html = await vite.transformIndexHtml('/', await readFile(path.join(root, 'index.html'), 'utf8'))
    const head = html.slice(0, html.indexOf('</head>'))
    expect(head.match(/<link rel="preload"[^>]*>/g)).toEqual([
      '<link rel="preload" href="/fonts/titillium-web-700.woff2" as="font" type="font/woff2" crossorigin="">',
      '<link rel="preload" href="/fonts/source-sans-pro-400.woff2" as="font" type="font/woff2" crossorigin="">',
    ])
    expect(head.indexOf('/_sleek/fonts.css')).toBeGreaterThan(head.indexOf('demo.productionready.io/main.css'))
    expect(head).not.toContain('fonts.googleapis.com')
  })

  it('serves every face, the fallbacks scaled to them, and the rules that use them', async () => {
    const css = await (await fetch(`${origin}/_sleek/fonts.css`)).text()
    expect(css.match(/@font-face\{font-family:"[^"]+"/g)!.length).toBe(16)
    expect(css).toContain(
      '@font-face{font-family:"Source Serif Pro Fallback";src:local("Times New Roman");size-adjust:',
    )
    expect(css).toContain('body{font-family:"Source Sans Pro","Source Sans Pro Fallback",sans-serif}')
    const font = await fetch(`${origin}/fonts/titillium-web-700.woff2`)
    expect([font.status, new TextDecoder().decode((await font.arrayBuffer()).slice(0, 4))]).toEqual([200, 'wOF2'])
  })
})
