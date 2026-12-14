import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { fallbackFace, fontMetrics, fontsCss } from '../fonts.js'

const dir = path.join(import.meta.dirname, 'fixtures')

describe('fonts', () => {
  it('isolates file ranges and measures one unrestricted fallback from the original in either order', async () => {
    const metricsSrc = '/fonts/titillium-web-700.woff2'
    const family = 'Test'
    const legacy = await fontsCss([{ family, files: [{ src: metricsSrc }] }], dir)
    const german = 'U+C4, U+D6, U+DC, U+DF, U+E4, U+F6, U+FC'
    const files = [400, 700].flatMap((weight) => [
      { src: `/${weight}-de`, weight, unicodeRange: german },
      { src: `/${weight}-basic`, weight, unicodeRange: 'U+0-7F, u+4??, U+10FFFF' },
      { src: `/${weight}-other`, weight },
    ])
    for (const order of [files, [...files].reverse()]) {
      const css = await fontsCss([{ family, metricsSrc, files: order }], dir)
      const lines = css.trim().split('\n')
      expect(lines.pop()).toBe(legacy.split('\n')[1])
      for (const weight of [400, 700]) {
        const rule = (name: string) => lines.find((line) => line.includes(`/${weight}-${name}`))
        expect(rule('de')).toContain(
          `font-weight:${weight};font-style:normal;font-display:swap;unicode-range:${german}`,
        )
        expect(rule('basic')).toContain('unicode-range:U+0-7F, u+4??, U+10FFFF')
        expect(rule('other')).toMatch(/font-display:swap}$/)
      }
    }
  })

  it.each(['', ' ', 'U+1,', 'U+1234567', 'U+110000', 'U+1-110000', 'U+11????', 'U+?0', 'U+FF-A', 'U+1;src:x', 'U+1-?'])(
    'rejects %j with the offending path',
    async (unicodeRange) => {
      const files = [{ src: '/fonts/titillium-web-700.woff2' }, { src: '/bad.woff2', unicodeRange }]
      await expect(fontsCss([{ family: 'Test', files }], dir)).rejects.toThrow('/bad.woff2')
    },
  )
  it("reads a WOFF2 file's metrics from its compressed tables (the same as its TTF's)", async () => {
    expect(fontMetrics(await readFile(path.join(dir, 'fonts/titillium-web-700.woff2')))).toEqual({
      unitsPerEm: 1000,
      ascent: 1133,
      descent: -388,
      lineGap: 0,
      xAvgCharWidth: 506,
    })
  })

  it('scales the fallback to the average glyph width, with the web font ascent, descent and line gap', () => {
    const metrics = { unitsPerEm: 1000, ascent: 1000, descent: -250, lineGap: 0, xAvgCharWidth: 441.40625 }
    expect(fallbackFace('X', metrics, 'Arial')).toBe(
      '@font-face{font-family:"X Fallback";src:local("Arial");size-adjust:100.00%;ascent-override:100.00%;descent-override:25.00%;line-gap-override:0.00%}',
    )
  })

  it('writes each file, the fallback face and the selector rule', async () => {
    const css = await fontsCss(
      [
        {
          family: 'Titillium Web',
          files: [{ src: '/fonts/titillium-web-700.woff2', weight: 700 }],
          selector: '.logo',
        },
      ],
      dir,
    )
    expect(css.split('\n')).toEqual([
      '@font-face{font-family:"Titillium Web";src:url("/fonts/titillium-web-700.woff2") format("woff2");font-weight:700;font-style:normal;font-display:swap}',
      expect.stringMatching(/^@font-face\{font-family:"Titillium Web Fallback";src:local\("Arial"\);size-adjust:/),
      '.logo{font-family:"Titillium Web","Titillium Web Fallback",sans-serif}',
      '',
    ])
  })
})
