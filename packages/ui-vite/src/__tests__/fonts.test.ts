import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { fallbackFace, fontMetrics, fontsCss } from '../fonts.js'

const dir = path.join(import.meta.dirname, 'fixtures')

describe('fonts', () => {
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
