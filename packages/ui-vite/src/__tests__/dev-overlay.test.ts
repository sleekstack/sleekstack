import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, expect, it, vi } from 'vitest'
import { diagnosticsOf, locationOf } from '../dev-overlay.js'
import { serverServices } from '../server-services.js'

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ui-vite-overlay-')))
// A stand-in for the app's `sleekstack` CLI: `check --json` reports one RPC File error.
const report = {
  ok: false,
  rpcErrors: [{ file: 'server/a.rpc.ts', line: 3, code: 'SLEEK_X', message: 'bad', fix: ['do this'], docs: '/docs/x' }],
}
fs.mkdirSync(path.join(root, 'node_modules/.bin'), { recursive: true })
fs.writeFileSync(path.join(root, 'node_modules/.bin/sleekstack'), `#!/bin/sh\necho '${JSON.stringify(report)}'\n`, {
  mode: 0o755,
})
let server: ViteDevServer | undefined
afterAll(async () => {
  await server?.close()
  fs.rmSync(root, { recursive: true, force: true })
})

it('finds the first frame in an app file', () => {
  const stack = `Error: x\n    at f (/app/node_modules/effect/a.js:1:2)\n    at g (/app/src/page.tsx:12:5)\n    at h (/app/src/b.ts:1:1)`
  expect(locationOf(stack, '/app')).toEqual({ file: '/app/src/page.tsx', line: 12, column: 5 })
  expect(locationOf(stack, '/other')).toBeUndefined()
})

it('reads every pass of a check report', () => {
  const components = { errors: [{ code: 'A' }], trees: [] }
  expect(diagnosticsOf({ ok: false, components, rpcErrors: [{ code: 'B' }] })).toEqual([{ code: 'A' }, { code: 'B' }])
})

it('in dev, gives start an error page, adds the browser listener, and shows the check result', async () => {
  server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [serverServices()],
    server: { middlewareMode: true, hmr: false, watch: null },
  })
  const page = (globalThis as Record<symbol, (e: unknown) => string>)[Symbol.for('@sleekstack/start/devErrorPage')]!
  expect(page(new Error('render failed <b>'))).toMatch(
    /^<script type="module">import \{ ErrorOverlay \} from '\/@vite\/client'[\s\S]*"message":"render failed \\u003cb>"/,
  )
  expect(await server.transformIndexHtml('/', '<html><head></head><body></body></html>')).toContain(
    "addEventListener('unhandledrejection'",
  )

  const sent = vi.spyOn(server.ws, 'send')
  server.watcher.emit('change', path.join(root, 'src/page.ts'))
  await vi.waitFor(() => expect(sent).toHaveBeenCalled(), { timeout: 5000 })
  expect(sent.mock.calls[0]![0]).toEqual({
    type: 'error',
    err: {
      message: 'SLEEK_X: bad',
      stack: 'fix: do this\ndocs: /docs/x',
      id: path.join(root, 'server/a.rpc.ts'),
      loc: { file: path.join(root, 'server/a.rpc.ts'), line: 3, column: 1 },
      plugin: 'sleekstack check',
    },
  })
})
