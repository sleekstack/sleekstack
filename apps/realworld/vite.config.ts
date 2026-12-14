import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fonts, serverServices, sleekstack, touchIcons } from '@sleekstack/ui-vite'
import sharp from 'sharp'
import { defineConfig } from 'vitest/config'
import { devMiddleware } from './dev'

/** `virtual:sleekstack/routes` from `app/`: the file-routes plugin alone, the only part of `sleekstack()` used here. */
export const routes = () => sleekstack().filter((p) => p.name === 'sleekstack:routes')

const bodyFiles = [400, 700].flatMap((weight) => [
  {
    src: `/fonts/source-sans-pro-${weight}-basic.woff2`,
    weight,
    preload: weight === 400,
    unicodeRange: 'U+0000-00C3,U+00C5-00D5,U+00D7-00DB,U+00DD-00DE,U+00E0-00E3,U+00E5-00F5,U+00F7-00FB,U+00FD-10FFFF',
  },
  {
    src: `/fonts/source-sans-pro-${weight}-de.woff2`,
    weight,
    unicodeRange: 'U+00C4,U+00D6,U+00DC,U+00DF,U+00E4,U+00F6,U+00FC',
  },
])
const missing = bodyFiles.filter(({ src }) => !existsSync(join(import.meta.dirname, 'public', src)))
if (missing.length && missing.length !== bodyFiles.length)
  throw new Error(`Missing Source Sans Pro subsets: ${missing.map(({ src }) => src).join(', ')}`)

/** Conduit's fonts, served from `public/fonts/`: the brand, body and article text show their metric-matched fallback while they load. */
const conduitFonts = fonts([
  {
    family: 'Titillium Web',
    files: [{ src: '/fonts/titillium-web-700.woff2', weight: 700, preload: true }],
    selector: '.navbar-brand, .logo-font',
  },
  {
    family: 'Source Sans Pro',
    metricsSrc: '/fonts/source-sans-pro-400.woff2',
    files: [
      ...(missing.length
        ? [
            { src: '/fonts/source-sans-pro-400.woff2', preload: true },
            { src: '/fonts/source-sans-pro-700.woff2', weight: 700 },
          ]
        : bodyFiles),
      { src: '/fonts/source-sans-pro-300.woff2', weight: 300 },
      { src: '/fonts/source-sans-pro-600.woff2', weight: 600 },
      { src: '/fonts/source-sans-pro-300-italic.woff2', weight: 300, style: 'italic' },
      { src: '/fonts/source-sans-pro-400-italic.woff2', style: 'italic' },
      { src: '/fonts/source-sans-pro-600-italic.woff2', weight: 600, style: 'italic' },
      { src: '/fonts/source-sans-pro-700-italic.woff2', weight: 700, style: 'italic' },
    ],
    selector: 'body',
  },
  {
    family: 'Source Serif Pro',
    files: [{ src: '/fonts/source-serif-pro-400.woff2' }, { src: '/fonts/source-serif-pro-700.woff2', weight: 700 }],
    fallback: 'Times New Roman',
    selector: '.article-content',
  },
  // One variable file draws every weight.
  { family: 'Merriweather Sans', files: [{ src: '/fonts/merriweather-sans.woff2', weight: '300 800' }] },
])

export default defineConfig({
  plugins: [
    routes(),
    conduitFonts,
    touchIcons({
      src: '/icon.svg',
      sizes: [152, 180],
      // The SVG has a 64-unit viewBox. Rasterize at the target resolution before resizing.
      render: (svg, size) =>
        sharp(svg, { density: (72 * size) / 64 })
          .resize(size, size)
          .png()
          .toBuffer(),
      async inspect(bytes) {
        const image = sharp(bytes, { failOn: 'warning' })
        const { format } = await image.metadata()
        const {
          info: { width, height },
        } = await image.raw().toBuffer({ resolveWithObject: true })
        return { format, width, height }
      },
    }),
    // Server Services and Controllers: generates `virtual:sleek/server`, its registry and `virtual:sleek/rpc` from the
    // RPC Files and `virtual:sleek/server-app` from the Controllers in `app/`, and keeps server files out of the browser.
    serverServices(),
    {
      // The server on the dev server: `server.ts`, loaded through Vite so an edit to it applies on the next request.
      // Registered here, not in a returned hook, so page navigations reach it before Vite's own `index.html`.
      name: 'realworld:start',
      configureServer: (server) => {
        server.middlewares.use(
          devMiddleware(
            async () => (await server.ssrLoadModule('/server.ts')).app,
            async (url) =>
              server.transformIndexHtml(url, await readFile(join(server.config.root, 'index.html'), 'utf8')),
            async (pathname) => (await server.ssrLoadModule('virtual:sleek/server-app')).isControllerPath(pathname),
          ),
        )
      },
    },
  ],
  test: {
    // The page tests drive real SSR, hydration, scrypt and SQLite end to end (~0.5 s for the auth flow here); a CI
    // runner shared with the other turbo test tasks runs them ~10x slower, past the 5 s default.
    testTimeout: 30_000,
    // Request logs off: a test run makes thousands of requests. Uploads go to a scratch folder.
    env: { LOG_LEVEL: 'warn', CONDUIT_UPLOADS: join(tmpdir(), 'conduit-test-uploads') },
  },
})
