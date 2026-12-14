import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import type { HtmlTagDescriptor, Plugin, ResolvedConfig } from 'vite'

/** One file of a family: its path under the public directory, and the weight and style it draws. */
export interface FontFile {
  readonly src: string
  readonly weight?: number | string
  readonly style?: 'normal' | 'italic'
  /** Fetched with the document, before any stylesheet asks for it: the faces seen first. */
  readonly preload?: boolean
  /** CSS Unicode points, intervals or trailing wildcards covered by this file. */
  readonly unicodeRange?: string
}

/** A self-hosted font family. */
export interface FontFamily {
  readonly family: string
  readonly files: ReadonlyArray<FontFile>
  /** Complete face under the public directory for fallback measurements. Defaults to the first file. */
  readonly metricsSrc?: string
  /** The installed font shown while it loads, scaled to its size: `Arial` (default) or `Times New Roman`. */
  readonly fallback?: 'Arial' | 'Times New Roman'
  /** The elements that use the family, set to it then its fallback, so the text does not move when it loads. */
  readonly selector?: string
}

/** The vertical and average-width metrics of a font, in its own units. */
export interface FontMetrics {
  readonly unitsPerEm: number
  readonly ascent: number
  readonly descent: number
  readonly lineGap: number
  readonly xAvgCharWidth: number
}

// The fallbacks' own metrics, from their `head`, `hhea` and `OS/2` tables.
const FALLBACKS: Readonly<Record<NonNullable<FontFamily['fallback']>, FontMetrics & { generic: string }>> = {
  Arial: { unitsPerEm: 2048, ascent: 1854, descent: -434, lineGap: 67, xAvgCharWidth: 904, generic: 'sans-serif' },
  'Times New Roman': {
    unitsPerEm: 2048,
    ascent: 1825,
    descent: -443,
    lineGap: 87,
    xAvgCharWidth: 821,
    generic: 'serif',
  },
}

// The WOFF2 known-table tags, by their 6-bit index.
const TAGS =
  'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
    .match(/.{4}\s?/g)!
    .map((t) => t.slice(0, 4))

/** The tables of a TrueType/OpenType file (`sfnt`), by tag. */
const sfntTables = (data: Buffer) => {
  const tables = new Map<string, Buffer>()
  for (let i = 0; i < data.readUInt16BE(4); i++) {
    const at = 12 + i * 16
    const offset = data.readUInt32BE(at + 8)
    tables.set(data.toString('latin1', at, at + 4), data.subarray(offset, offset + data.readUInt32BE(at + 12)))
  }
  return tables
}

/** The tables of a WOFF2 file, by tag; `glyf`, `loca` and `hmtx` may be in their transformed form. */
const woff2Tables = (data: Buffer) => {
  let at = 48
  const base128 = () => {
    let value = 0
    for (let i = 0; i < 5; i++) {
      const byte = data[at++]!
      value = value * 128 + (byte & 0x7f)
      if (!(byte & 0x80)) return value
    }
    throw new Error('fonts: a malformed WOFF2 table directory')
  }
  const entries: Array<{ tag: string; length: number }> = []
  for (let i = 0; i < data.readUInt16BE(12); i++) {
    const flags = data[at++]!
    const tag = (flags & 0x3f) === 0x3f ? data.toString('latin1', (at += 4) - 4, at) : TAGS[flags & 0x3f]!
    const version = flags >> 6
    const length = base128()
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0
    entries.push({ tag, length: transformed ? base128() : length })
  }
  const stream = brotliDecompressSync(data.subarray(at, at + data.readUInt32BE(20)))
  const tables = new Map<string, Buffer>()
  let offset = 0
  for (const { tag, length } of entries) {
    tables.set(tag, stream.subarray(offset, offset + length))
    offset += length
  }
  return tables
}

/**
 * A WOFF2, TrueType or OpenType file's metrics: `unitsPerEm` (`head`), ascent, descent and line gap (`hhea`), and
 * `xAvgCharWidth` (`OS/2`).
 */
export const fontMetrics = (data: Buffer): FontMetrics => {
  const tables = data.toString('latin1', 0, 4) === 'wOF2' ? woff2Tables(data) : sfntTables(data)
  const table = (tag: string) => {
    const t = tables.get(tag)
    if (!t) throw new Error(`fonts: the font has no ${tag} table`)
    return t
  }
  const hhea = table('hhea')
  return {
    unitsPerEm: table('head').readUInt16BE(18),
    ascent: hhea.readInt16BE(4),
    descent: hhea.readInt16BE(6),
    lineGap: hhea.readInt16BE(8),
    xAvgCharWidth: table('OS/2').readInt16BE(2),
  }
}

const percent = (n: number) => `${(n * 100).toFixed(2)}%`

/**
 * The `@font-face` of `family`'s fallback: the installed font scaled so its average glyph is as wide as the web
 * font's, with the web font's ascent, descent and line gap.
 * shortcut: widths compare `OS/2` `xAvgCharWidth`, an average over every glyph; weigh by letter frequency (as
 * capsize does) if a fallback still shifts the text noticeably.
 */
export const fallbackFace = (family: string, metrics: FontMetrics, fallback: NonNullable<FontFamily['fallback']>) => {
  const f = FALLBACKS[fallback]
  const sizeAdjust = metrics.xAvgCharWidth / metrics.unitsPerEm / (f.xAvgCharWidth / f.unitsPerEm)
  const scaled = (n: number) => percent(Math.abs(n) / metrics.unitsPerEm / sizeAdjust)
  return `@font-face{font-family:${JSON.stringify(`${family} Fallback`)};src:local(${JSON.stringify(fallback)});size-adjust:${percent(sizeAdjust)};ascent-override:${scaled(metrics.ascent)};descent-override:${scaled(metrics.descent)};line-gap-override:${scaled(metrics.lineGap)}}`
}

const validRange = (value: string) => {
  const match = /^u\+([a-f0-9]{1,6})(?:-([a-f0-9]{1,6}))?$/i.exec(value)
  if (match) {
    const start = parseInt(match[1]!, 16)
    const end = match[2] ? parseInt(match[2], 16) : start
    return start <= end && end <= 0x10ffff
  }
  return (
    /^u\+[a-f0-9]*\?+$/i.test(value) &&
    value.length <= 8 &&
    parseInt(value.slice(2).replaceAll('?', 'F'), 16) <= 0x10ffff
  )
}

const rangeDescriptor = ({ src, unicodeRange }: FontFile) => {
  if (unicodeRange === undefined) return ''
  if (!unicodeRange.split(',').every((part) => validRange(part.trim())))
    throw new Error(`fonts: invalid unicode-range for ${src}: ${unicodeRange}`)
  return `;unicode-range:${unicodeRange}`
}

/** The stylesheet `fonts` serves: every file's `@font-face`, each family's fallback face and its selector's rule. */
export const fontsCss = async (families: ReadonlyArray<FontFamily>, publicDir: string): Promise<string> => {
  const rules: string[] = []
  for (const { family, files, metricsSrc, fallback = 'Arial', selector } of families) {
    for (const f of files)
      rules.push(
        `@font-face{font-family:${JSON.stringify(family)};src:url(${JSON.stringify(f.src)}) format("woff2");font-weight:${f.weight ?? 400};font-style:${f.style ?? 'normal'};font-display:swap${rangeDescriptor(f)}}`,
      )
    const reference = await readFile(path.join(publicDir, metricsSrc ?? files[0]!.src))
    rules.push(fallbackFace(family, fontMetrics(reference), fallback))
    if (selector)
      rules.push(
        `${selector}{font-family:${JSON.stringify(family)},${JSON.stringify(`${family} Fallback`)},${FALLBACKS[fallback].generic}}`,
      )
  }
  return `${rules.join('\n')}\n`
}

/** Where the stylesheet is served and built. */
export const FONTS_CSS = '/_sleek/fonts.css'

/**
 * Self-hosted fonts from the public directory: one stylesheet (`/_sleek/fonts.css`) with each file's `@font-face`
 * (`font-display: swap`) and each family's fallback scaled to its metrics, linked from `index.html` after the page's
 * own stylesheets, and a `preload` link for each file marked `preload`.
 */
export const fonts = (families: ReadonlyArray<FontFamily>): Plugin => {
  let config: ResolvedConfig
  const css = () => fontsCss(families, config.publicDir)
  return {
    name: 'sleekstack:fonts',
    configResolved: (resolved) => void (config = resolved),
    configureServer: (server) => {
      server.middlewares.use(FONTS_CSS, (_req, res, next) =>
        css().then((body) => {
          res.setHeader('content-type', 'text/css; charset=utf-8')
          res.end(body)
        }, next),
      )
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: FONTS_CSS.slice(1), source: await css() })
    },
    transformIndexHtml: (): HtmlTagDescriptor[] => [
      ...families.flatMap((f) =>
        f.files
          .filter((file) => file.preload)
          .map((file): HtmlTagDescriptor => ({
            tag: 'link',
            attrs: { rel: 'preload', href: file.src, as: 'font', type: 'font/woff2', crossorigin: '' },
            injectTo: 'head-prepend',
          })),
      ),
      { tag: 'link', attrs: { rel: 'stylesheet', href: FONTS_CSS }, injectTo: 'head' },
    ],
  }
}
