import { execFile } from 'node:child_process'
import { EventEmitter } from 'node:events'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { JSDOM } from 'jsdom'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, expect, it, vi } from 'vitest'
import { devOverlay, diagnosticsOf, locationOf } from '../dev-overlay.js'
import { serverServices } from '../server-services.js'

vi.mock('node:child_process', async (load) => {
  const child = await load<typeof import('node:child_process')>()
  return { ...child, execFile: vi.fn(child.execFile) }
})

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

const fixture = () => {
  const ws = Object.assign(new EventEmitter(), { send: vi.fn() })
  const watcher = new EventEmitter()
  const client = () => {
    const socket = {}
    ws.emit('connection', socket, { headers: { origin: 'http://localhost:5173', host: 'localhost:5173' } })
    const send = vi.fn()
    return { send, request: (name: string, data?: unknown) => ws.emit(name, data, { socket, send }) }
  }
  const modules = new Map()
  const logger = { error: vi.fn() }
  const vite = {
    ws,
    watcher,
    config: { logger, base: '/' },
    environments: { client: { moduleGraph: { urlToModuleMap: modules } } },
  }
  return {
    ws,
    watcher,
    client,
    modules,
    logger,
    start: (dir: string) => devOverlay(vite as unknown as ViteDevServer, dir),
  }
}

it('answers a connected Vite socket using its served transform and origin', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sleek-map-')))
  fs.writeFileSync(path.join(dir, 'test.ts'), 'type T = string\nthrow new Error("boom")')
  const vite = await createServer({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, watch: null },
  })
  const stop = devOverlay(vite, dir)
  try {
    await vite.listen()
    const origin = new URL(vite.resolvedUrls!.local[0]!).origin
    const dom = new JSDOM('', { url: origin })
    const url = origin + '/test.ts'
    const code = await (await fetch(url)).text()
    const socket = new dom.window.WebSocket(
      origin.replace('http:', 'ws:') + '/?token=' + vite.config.webSocketToken,
      'vite-hmr',
    )
    try {
      const replies: Array<{ event: string; data: unknown }> = []
      socket.onmessage = (e) => replies.push(JSON.parse(e.data))
      await vi.waitFor(() => expect(socket.readyState).toBe(1))
      const frames = [{ url, line: code.slice(0, code.indexOf('throw')).split('\n').length, column: 7 }]
      socket.send(JSON.stringify({ type: 'custom', event: 'sleek:map', data: { id: 8, frames } }))
      await vi.waitFor(() =>
        expect(replies).toContainEqual({
          type: 'custom',
          event: 'sleek:mapped',
          data: { id: 8, loc: { file: path.join(dir, 'test.ts'), line: 2, column: 7 } },
        }),
      )
    } finally {
      socket.close()
      dom.window.close()
    }
  } finally {
    stop()
    await vite.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

it('maps only current, bounded same-origin client frames and replies privately', () => {
  const f = fixture()
  const stop = f.start('/project')
  try {
    const a = f.client(),
      b = f.client()
    const map = { version: 3, names: [], sources: ['view.ts'], mappings: ';EAGE' }
    f.modules.set('/view.ts', {
      file: '/project/view.ts',
      lastHMRTimestamp: 1730000000000,
      transformResult: { map, code: '\n  call()' },
    })
    const frame = { url: 'http://localhost:5173/view.ts?t=1730000000000', line: 2, column: 3 }
    const request = (frames: unknown[]) => {
      a.request('sleek:map', { id: 1, frames })
      return a.send.mock.calls.at(-1)
    }
    expect(request([null, frame])).toEqual([
      'sleek:mapped',
      { id: 1, loc: { file: '/project/view.ts', line: 4, column: 3 } },
    ])
    for (const invalid of [
      { line: 0 },
      { column: 1 },
      { column: 99999 },
      { line: 1.5 },
      { url: frame.url.replace('localhost', 'other') },
      { url: frame.url.replace('173', '174') },
      { url: frame.url.split('?')[0] },
      { url: frame.url + '&v=bad' },
    ])
      expect(request([{ ...frame, ...invalid }])).toEqual(['sleek:mapped', { id: 1 }])
    expect(request([...Array(100).fill(null), frame])).toEqual(['sleek:mapped', { id: 1 }])
    for (const source of ['../private.ts', '/project/node_modules/dep.ts', 'virtual:foo']) {
      map.sources = [source]
      expect(request([frame])).toEqual(['sleek:mapped', { id: 1 }])
    }
    expect(b.send).not.toHaveBeenCalled()
    expect(f.ws.send).not.toHaveBeenCalled()
  } finally {
    stop()
  }
  expect(f.ws.eventNames()).toEqual([])
})

it('finds the first frame in an app file', () => {
  const stack = `Error: x\n    at f (/app/node_modules/effect/a.js:1:2)\n    at g (/app/src/page.tsx:12:5)\n    at h (/app/src/b.ts:1:1)`
  expect(locationOf(stack, '/app')).toEqual({ file: '/app/src/page.tsx', line: 12, column: 5 })
  expect(locationOf(stack, '/other')).toBeUndefined()
  expect(locationOf('    at Page (/app/app/(home)/page.tsx:8:12)', '/app')).toEqual({
    file: '/app/app/(home)/page.tsx',
    line: 8,
    column: 12,
  })
  expect(locationOf('    at Page (/app/../other/page.tsx:8:12)', '/app')).toBeUndefined()
})

it('keeps every distinct message, including different messages or columns on one line', () => {
  const first = report.rpcErrors[0]!
  const other = { ...first, message: 'other' }
  const column = { ...first, column: 7 }
  const components = { errors: [first], trees: [] }
  expect(
    diagnosticsOf({ ok: false, components, rpcErrors: [{ ...first, file: './server/a.rpc.ts' }, other, column] }),
  ).toEqual([first, other, column])
})

it('serializes edits, retains the last valid snapshot on tooling failure and replays privately', () => {
  vi.useFakeTimers()
  const runs: Array<(error: unknown, stdout: string) => void> = []
  const kill = vi.fn()
  const child = vi.mocked(execFile)
  child.mockImplementation(((_bin: string, _args: string[], _options: unknown, done: (typeof runs)[number]) => {
    runs.push(done)
    return { kill }
  }) as unknown as typeof execFile)
  const f = fixture()
  const stop = f.start(root)
  try {
    const a = f.client(),
      b = f.client()
    f.watcher.emit('add', 'a.ts')
    runs[0]!(null, JSON.stringify({ ok: true }))
    expect(f.ws.send).not.toHaveBeenCalled()
    vi.advanceTimersByTime(300)
    runs[1]!({ code: 1 }, JSON.stringify(report))
    expect(f.ws.send).toHaveBeenCalledWith(
      'sleek:checks',
      expect.objectContaining({ revision: 1, findings: [expect.objectContaining({ message: 'bad' })] }),
    )
    f.watcher.emit('change', 'b.tsx')
    vi.advanceTimersByTime(300)
    runs[2]!(null, '{')
    expect(f.logger.error).toHaveBeenCalledOnce()
    a.request('sleek:checks:ready', { token: 1 })
    expect(a.send).toHaveBeenCalledWith('sleek:checks', expect.objectContaining({ token: 1, revision: 1 }))
    expect(b.send).not.toHaveBeenCalled()
    f.watcher.emit('unlink', 'a.ts')
    vi.advanceTimersByTime(300)
    f.watcher.emit('change', 'b.tsx')
    vi.advanceTimersByTime(300)
    expect(runs).toHaveLength(4)
    runs[3]!({ code: 1 }, JSON.stringify(report))
    runs[4]!(null, '{"ok":true}')
    expect(f.ws.send).toHaveBeenCalledTimes(2)
    expect(f.ws.send).toHaveBeenLastCalledWith('sleek:checks', expect.objectContaining({ revision: 4, findings: [] }))
    f.watcher.emit('change', 'b.tsx')
    vi.advanceTimersByTime(300)
    stop()
    expect(kill).toHaveBeenCalledOnce()
    runs[5]!(null, JSON.stringify(report))
    expect(f.ws.send).toHaveBeenCalledTimes(2)
    expect(f.watcher.eventNames()).toEqual([])
    expect(f.ws.eventNames()).toEqual([])
  } finally {
    stop()
    child.mockReset()
    vi.useRealTimers()
  }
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
  expect(sent).toHaveBeenCalledWith('sleek:checks', {
    session: expect.any(String),
    revision: 1,
    findings: [{ ...report.rpcErrors[0], file: path.join(root, 'server/a.rpc.ts') }],
  })
  await server.close()
  server = undefined
  expect(Reflect.has(globalThis, Symbol.for('@sleekstack/start/devErrorPage'))).toBe(false)
})
