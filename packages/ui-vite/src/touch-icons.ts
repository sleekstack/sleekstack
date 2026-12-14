import { createHash } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import type { HtmlTagDescriptor, Plugin, ResolvedConfig } from 'vite'

export interface TouchIconsOptions {
  /** Root-relative path to a trusted SVG in the public directory. */
  readonly src: string
  readonly sizes: readonly number[]
  readonly render: (svg: Uint8Array, size: number) => Promise<Uint8Array>
  /** Decode the entire image, not just its header. */
  readonly inspect: (bytes: Uint8Array) => Promise<{ format: string; width: number; height: number }>
}

const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const failure = (size: string | number, file: string, cause: unknown) =>
  new Error(`touchIcons: ${size}px ${file}: ${cause instanceof Error ? cause.message : cause}`, { cause })

/** Generate content-addressed PNG shortcuts from a public SVG, without shipping a rasterizer to the browser. */
export const touchIcons = ({ src, sizes, render, inspect }: TouchIconsOptions): Plugin => {
  const unique = [...new Set(sizes)]
  if (!unique.length || unique.some((size) => !Number.isSafeInteger(size) || size <= 0))
    throw new Error(`touchIcons: expected positive integer sizes for ${src}, got [${sizes}]`)
  let config: ResolvedConfig
  const source = async () => {
    try {
      if (!/^\/(?!\/)[^\\?#]+\.svg$/i.test(src) || src.split('/').includes('..'))
        throw new Error('expected a public SVG path')
      const dir = await realpath(config.publicDir)
      const file = await realpath(path.join(dir, src))
      const relative = path.relative(dir, file)
      if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative))
        throw new Error('outside publicDir')
      return await readFile(file)
    } catch (cause) {
      throw failure(unique.join(', '), src, cause)
    }
  }
  const verify = async (bytes: Uint8Array, size: number) => {
    const { format, width, height } = await inspect(bytes)
    if (format !== 'png' || width !== size || height !== size)
      throw new Error(`expected ${size}x${size} png, got ${width}x${height} ${format}`)
  }
  const generate = async (svg: Buffer) => {
    const icons = new Map<string, { size: number; bytes: Uint8Array; hash: string }>()
    for (const size of unique) {
      try {
        const bytes = await render(svg, size)
        await verify(bytes, size)
        const hash = digest(bytes)
        icons.set(`/_sleek/touch-${size}-${hash}.png`, { size, bytes, hash })
      } catch (cause) {
        throw failure(size, src, cause)
      }
    }
    return icons
  }
  let generation: ReturnType<typeof generate> | undefined
  let previous: Buffer | undefined
  const current = async () => {
    if (config.command === 'build' && generation) return generation
    const svg = await source()
    if (!generation || !previous?.equals(svg)) {
      previous = svg
      generation = generate(svg)
    }
    return generation
  }
  return {
    name: 'sleekstack:touch-icons',
    applyToEnvironment: (environment) => environment.config.consumer === 'client',
    configResolved: (resolved) => {
      config = resolved
    },
    buildStart() {
      generation = undefined
      this.addWatchFile(path.join(config.publicDir, src))
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const href = req.url?.split('?')[0]
        if (!href?.startsWith('/_sleek/touch-')) return next()
        current().then((icons) => {
          const icon = icons.get(href)
          if (!icon) return next()
          res.setHeader('content-type', 'image/png')
          res.end(icon.bytes)
        }, next)
      })
    },
    async transformIndexHtml(): Promise<HtmlTagDescriptor[]> {
      return Array.from(await current(), ([href, { size }]) => ({
        tag: 'link',
        injectTo: 'head',
        attrs: { rel: 'apple-touch-icon', type: 'image/png', sizes: `${size}x${size}`, href },
      }))
    },
    async generateBundle() {
      for (const [href, { bytes }] of await current())
        this.emitFile({ type: 'asset', fileName: href.slice(1), source: bytes })
    },
    writeBundle: {
      order: 'post',
      sequential: true,
      async handler(output) {
        for (const [href, { size, hash }] of await current()) {
          const file = path.join(output.dir ?? path.resolve(config.root, config.build.outDir), href)
          try {
            const bytes = await readFile(file)
            await verify(bytes, size)
            if (digest(bytes) !== hash) throw new Error('content digest mismatch')
          } catch (cause) {
            throw failure(size, file, cause)
          }
        }
      },
    },
  }
}
