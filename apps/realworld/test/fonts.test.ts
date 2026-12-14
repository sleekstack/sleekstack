// The self-hosted fonts through the app's own Vite config: the document preloads the faces seen first and links the
// fonts stylesheet after the template's, which the dev server serves with every face and each family's fallback.
import { readFile } from 'node:fs/promises'
import { createServer as listen } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { createServer } from 'vite'
import { fallbackFace, fontMetrics } from '@sleekstack/ui-vite'
import { openSync } from 'fontkit'
import { german, publicDir, subsets, supplied } from './font-files'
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
  it.skipIf(!supplied).each([400, 700])('serves complementary subsets for weight %i', async (weight) => {
    const css = await (await fetch(`${origin}/_sleek/fonts.css`)).text()
    const cmap = (src: string) => {
      const font = openSync(path.join(publicDir, src))
      if (!('characterSet' in font)) throw new Error(src)
      return new Set(font.characterSet.filter((point) => font.hasGlyphForCodePoint(point)))
    }
    const original = `/fonts/source-sans-pro-${weight}.woff2`
    expect(css).not.toContain(original)
    const coverage = new Set<number>()
    for (const src of subsets.filter((file) => file.includes(`-${weight}-`))) {
      const rule = css.split('\n').find((line) => line.includes(src))!
      expect(rule).toContain(`font-weight:${weight};font-style:normal;font-display:swap;unicode-range:`)
      const characters = cmap(src)
      const range = src.endsWith('-de.woff2')
        ? 'U+00C4,U+00D6,U+00DC,U+00DF,U+00E4,U+00F6,U+00FC'
        : 'U+0000-00C3,U+00C5-00D5,U+00D7-00DB,U+00DD-00DE,U+00E0-00E3,U+00E5-00F5,U+00F7-00FB,U+00FD-10FFFF'
      expect(rule.replaceAll(' ', '')).toContain(`unicode-range:${range}}`)
      for (const point of cmap(original)) {
        if (
          german.replaceAll(' ', '').includes(String.fromCodePoint(point)) === src.endsWith('-de.woff2') &&
          characters.has(point)
        )
          coverage.add(point)
      }
      if (src.endsWith('-de.woff2'))
        for (const letter of german.split(' ')) expect(characters.has(letter.charCodeAt(0)), letter).toBe(true)
    }
    expect(coverage).toEqual(cmap(original))
  })
  it('the document preloads the brand and body faces and links the fonts after the template stylesheets', async () => {
    const html = await vite.transformIndexHtml('/', await readFile(path.join(root, 'index.html'), 'utf8'))
    const head = html.slice(0, html.indexOf('</head>'))
    expect(head.match(/<link rel="preload"[^>]*>/g)).toEqual([
      '<link rel="preload" href="/fonts/titillium-web-700.woff2" as="font" type="font/woff2" crossorigin="">',
      `<link rel="preload" href="/fonts/source-sans-pro-400${supplied ? '-basic' : ''}.woff2" as="font" type="font/woff2" crossorigin="">`,
    ])
    const theme = head.indexOf('/assets/theme/styles.css')
    expect(theme).toBeGreaterThan(0)
    expect(head.indexOf('/_sleek/fonts.css')).toBeGreaterThan(theme)
    expect(head).not.toContain('fonts.googleapis.com')
  })

  it('serves every face, the fallbacks scaled to them, and the rules that use them', async () => {
    const css = await (await fetch(`${origin}/_sleek/fonts.css`)).text()
    const original = await readFile(path.join(publicDir, 'fonts/source-sans-pro-400.woff2'))
    expect(css).toContain(fallbackFace('Source Sans Pro', fontMetrics(original), 'Arial'))
    const rules = css.split('\n').filter((line) => line.includes('src:url('))
    const unrestricted = [
      'titillium-web-700',
      'merriweather-sans',
      'source-serif-pro-400',
      'source-serif-pro-700',
      ...[300, 400, 600, 700].map((w) => `source-sans-pro-${w}-italic`),
      ...(supplied ? [300, 600] : [300, 400, 600, 700]).map((w) => `source-sans-pro-${w}`),
    ]
    for (const name of unrestricted)
      expect(rules.find((line) => line.includes(`/${name}.woff2`))).toMatch(/font-display:swap}$/)
    expect(css.indexOf('.navbar-brand')).toBeLessThan(css.indexOf('body{'))
    expect(css.indexOf('.article-content')).toBeGreaterThan(css.indexOf('body{'))
    expect(css).toContain(
      '@font-face{font-family:"Source Serif Pro Fallback";src:local("Times New Roman");size-adjust:',
    )
    expect(css).toContain('body{font-family:"Source Sans Pro","Source Sans Pro Fallback",sans-serif}')
    const font = await fetch(`${origin}/fonts/titillium-web-700.woff2`)
    expect([font.status, new TextDecoder().decode((await font.arrayBuffer()).slice(0, 4))]).toEqual([200, 'wOF2'])
  })
})
