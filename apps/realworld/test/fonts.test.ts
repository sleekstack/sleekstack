// The self-hosted fonts through the app's own Vite config: the document preloads the faces seen first and links the
// fonts stylesheet after the template's, which the dev server serves with every face and each family's fallback.
import { readFile } from 'node:fs/promises'
import { createServer as listen } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { createServer } from 'vite'
import { fallbackFace, fontMetrics } from '@sleekstack/ui-vite'
import { openSync } from 'fontkit'
import { german, publicDir, subsets } from './font-files'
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
  it.each([400, 700])('serves complementary subsets for weight %i', async (weight) => {
    const css = await (await fetch(`${origin}/_sleek/fonts.css`)).text()
    const cmap = (src: string) => {
      const font = openSync(path.join(publicDir, src))
      if (!('characterSet' in font)) throw new Error(src)
      if (src.includes('conduit-sans')) {
        expect(font.familyName).toBe('Conduit Sans')
        expect(font.postscriptName).toBe(
          `ConduitSans-${weight === 400 ? 'Regular' : 'Bold'}${src.endsWith('-de.woff2') ? 'DE' : 'Basic'}`,
        )
      }
      return new Set(font.characterSet.filter((point) => font.hasGlyphForCodePoint(point)))
    }
    const original = `/fonts/source-sans-pro-${weight}.woff2`
    expect(css).not.toContain(original)
    const originalPoints = cmap(original)
    const de = new Set(german.split(' ').map((letter) => letter.charCodeAt(0)))
    const basic = new Set([...originalPoints].filter((point) => !de.has(point)))
    expect(new Set([...basic, ...de])).toEqual(originalPoints)
    for (const src of subsets.filter((file) => file.includes(`-${weight}-`))) {
      const rules = css.split('\n').filter((line) => line.includes(src))
      const characters = cmap(src)
      expect(characters).toEqual(src.endsWith('-de.woff2') ? de : basic)
      const advertised = new Set<number>()
      for (const rule of rules) {
        expect(rule).toContain(`font-weight:${weight};font-style:normal;font-display:swap;unicode-range:`)
        for (const part of rule.match(/unicode-range:([^}]+)/)![1]!.split(',')) {
          const [start, end = start] = part
            .trim()
            .slice(2)
            .split('-')
            .map((hex) => parseInt(hex, 16))
          for (let point = start; point <= end; point++) advertised.add(point)
        }
      }
      expect(advertised).toEqual(characters)
    }
  })
  it('the document preloads the brand and body faces and links the fonts after the template stylesheets', async () => {
    const html = await vite.transformIndexHtml('/', await readFile(path.join(root, 'index.html'), 'utf8'))
    const head = html.slice(0, html.indexOf('</head>'))
    expect(head.match(/<link rel="preload"[^>]*>/g)).toEqual([
      '<link rel="preload" href="/fonts/titillium-web-700.woff2" as="font" type="font/woff2" crossorigin="">',
      '<link rel="preload" href="/fonts/conduit-sans-400-basic.woff2" as="font" type="font/woff2" crossorigin="">',
    ])
    const theme = head.indexOf('/assets/theme/styles.css')
    expect(theme).toBeGreaterThan(0)
    expect(head.indexOf('/_sleek/fonts.css')).toBeGreaterThan(theme)
    expect(head).not.toContain('fonts.googleapis.com')
  })

  it('serves every face, the fallbacks scaled to them, and the rules that use them', async () => {
    const css = await (await fetch(`${origin}/_sleek/fonts.css`)).text()
    const original = await readFile(path.join(publicDir, 'fonts/source-sans-pro-400.woff2'))
    expect(css).toContain(fallbackFace('Conduit Sans', fontMetrics(original), 'Arial'))
    const rules = css.split('\n').filter((line) => line.includes('src:url('))
    const unrestricted = [
      'titillium-web-700',
      'merriweather-sans',
      'source-serif-pro-400',
      'source-serif-pro-700',
      ...[300, 400, 600, 700].map((w) => `source-sans-pro-${w}-italic`),
      ...[300, 600].map((w) => `source-sans-pro-${w}`),
    ]
    for (const name of unrestricted)
      expect(rules.find((line) => line.includes(`/${name}.woff2`))).toMatch(/font-display:swap}$/)
    expect(css.indexOf('.navbar-brand')).toBeLessThan(css.indexOf('body{'))
    expect(css.indexOf('.article-content')).toBeGreaterThan(css.indexOf('body{'))
    expect(css).toContain(
      '@font-face{font-family:"Source Serif Pro Fallback";src:local("Times New Roman");size-adjust:',
    )
    expect(css).toContain('body{font-family:"Conduit Sans","Conduit Sans Fallback",sans-serif}')
    const font = await fetch(`${origin}/fonts/titillium-web-700.woff2`)
    expect([font.status, new TextDecoder().decode((await font.arrayBuffer()).slice(0, 4))]).toEqual([200, 'wOF2'])
  })
})
