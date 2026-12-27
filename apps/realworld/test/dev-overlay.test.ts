import { execFileSync, spawn } from 'node:child_process'
import { EventEmitter, once } from 'node:events'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { createServer as http } from 'node:http'
import { Effect } from 'effect'
import { Cache } from '@sleekstack/cache'
import { start } from '@sleekstack/start'
import { devMiddleware } from '../dev'
import { tmpdir } from 'node:os'
import { Script } from 'node:vm'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import { afterEach, expect, it, vi } from 'vitest'
import { BROWSER_ERRORS, devOverlay } from '../../../packages/ui-vite/src/dev-overlay'

vi.hoisted(() => {
  process.env.CONDUIT_DB = ':memory:'
})
const root = join(__dirname, '..')
const cleanup: Array<() => unknown> = []
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()!()
})

const copy = (cli = true) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'conduit-overlay-')))
  cleanup.push(() => rmSync(dir, { recursive: true, force: true }))
  for (const file of readdirSync(root)) {
    if (file.startsWith('.') || ['data', 'dist', 'node_modules', 'test'].includes(file)) continue
    cpSync(join(root, file), join(dir, file), { recursive: true })
  }
  const modules = join(root, 'node_modules')
  mkdirSync(join(dir, 'node_modules'))
  for (const name of readdirSync(modules)) {
    if (!name.startsWith('.') || (cli && name === '.bin'))
      symlinkSync(join(modules, name), join(dir, 'node_modules', name), 'dir')
  }
  const config = JSON.parse(readFileSync(join(root, 'tsconfig.json'), 'utf8'))
  config.extends = resolve(root, config.extends)
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config))
  return dir
}

const origin = 'http://localhost:5173'
const browser = (events = new EventEmitter(), html = '') => {
  const require = createRequire(import.meta.url)
  const { JSDOM } = require('jsdom')
  const w = new JSDOM(`<body>${html}`, { url: origin, runScripts: 'outside-only' }).window
  cleanup.push(() => {
    w.dispatchEvent(new w.Event('pagehide'))
    w.close()
  })
  const editors: string[] = []
  w.reportError ??= (error: Error) => w.dispatchEvent(new w.ErrorEvent('error', { error }))
  w.fetch = (url: URL | string) => {
    const request = new URL(url, origin)
    if (request.pathname === '/__open-in-editor') editors.push(request.searchParams.get('file')!)
  }
  // Use Vite's own custom element without starting a second HMR connection.
  const source = readFileSync(
    require.resolve('vite/package.json').replace('package.json', 'dist/client/client.mjs'),
    'utf8',
  )
  const overlay = source.slice(
    source.indexOf('const hmrConfigName'),
    source.indexOf('// src/client/client.ts', source.indexOf('const hmrConfigName')),
  )
  const hot = new EventEmitter()
  const client = { send: hot.emit.bind(hot), socket: {} }
  events.on('broadcast', client.send)
  cleanup.push(() => events.off('broadcast', client.send))
  events.emit('connection', client.socket, { headers: { origin, host: new URL(origin).host } })
  const start = () =>
    w.Function(
      'createHotContext',
      '__HMR_CONFIG_NAME__',
      '__BASE__',
      overlay.replaceAll('import.meta.url', JSON.stringify(origin)) +
        '\n' +
        BROWSER_ERRORS.slice(BROWSER_ERRORS.indexOf('\n') + 1),
    )(
      () =>
        Object.assign(hot, {
          send: (event: string, data: unknown) => events.emit(event, data, client),
          dispose: vi.fn(),
        }),
      'server.hmr',
      '/',
    )
  const panel = (): ShadowRoot | undefined => w.document.querySelector('vite-error-overlay')?.shadowRoot
  const links = () => Array.from(panel()?.querySelectorAll<HTMLElement>('.file-link') ?? [])
  const text = () => panel()?.querySelector('.window')?.textContent ?? ''
  const fail = (message: string) => w.dispatchEvent(new w.ErrorEvent('error', { message }))
  return { w, hot, start, editors, links, text, fail }
}

const tooling = async (dir: string) => {
  const server = await createServer({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'imports',
        resolveId(id) {
          if (id.startsWith('virtual:')) return { id, external: true }
        },
      },
    ],
  })
  cleanup.push(() => server.close())
  const events = Object.assign(new EventEmitter(), {
    send(name: string, data: unknown) {
      events.emit('broadcast', name, data)
    },
  })
  cleanup.push(devOverlay(Object.assign(Object.create(server), { ws: events }), dir))
  return { server, events }
}

// The positions are those V8 gives an error, and thence runs on another engine.
it.skipIf(process.versions.bun)(
  'opens both original Favorite positions and keeps reportError without a map',
  async () => {
    const dir = copy(false)
    const url = '/modules/articles/presentation/preview.tsx'
    const file = join(dir, url)
    const original = readFileSync(file, 'utf8')
    const fault = `  if (toggle) throw new Error('favorite throw')\n  return Promise.reject(new Error('favorite rejection'))`
    const source = original.replace('  const [result, run]', fault + '\n  const [result, run]')
    writeFileSync(file, source)
    const { server, events } = await tooling(dir)
    const result = (await server.transformRequest(url))!
    const page = browser(events)
    page.start()
    const positions: string[] = []
    for (const message of ['favorite throw', 'favorite rejection']) {
      const position = (code: string) => {
        const lines = code.split('\n')
        const i = lines.findIndex((line) => line.includes(message))
        return [i + 1, lines[i]!.indexOf('new Error') + 1]
      }
      const [line, column] = position(result.code)
      expect(line).not.toBe(position(source)[0])
      positions.push([file, ...position(source)].join(':'))
      // Execute the transformed fault at its served offsets without importing the rest of the app.
      const throwing = message.endsWith('throw')
      const statement = result.code.split('\n')[line - 1].slice(column - 1)
      const prefix = throwing ? 'throw ' : 'Promise.reject('
      const script = new Script(prefix + statement, {
        filename: origin + url,
        lineOffset: line - 1,
        columnOffset: column - 1 - prefix.length,
      })
      try {
        await script.runInNewContext()
        throw new Error('Expected Favorite to fail')
      } catch (error) {
        expect(error).toMatchObject({ message })
        page.w.dispatchEvent(
          throwing
            ? new page.w.ErrorEvent('error', { error })
            : Object.assign(new page.w.Event('unhandledrejection'), { reason: error }),
        )
      }
    }
    result.map = null
    const error = new page.w.Error('unmapped')
    error.stack = `at Favorite (${origin}${url}:3:1)`
    page.w.reportError(error)
    expect(page.text()).toContain('unmapped')
    page.links().forEach((link) => link.click())
    expect(page.editors).toEqual(positions)
  },
)

it(
  'replays complete Settings and editor checks after each fix without losing a failure',
  { timeout: 120000 },
  async () => {
    const dir = copy()
    const files = ['settings', 'editor'].map((name) => join(dir, 'app/(guarded)', name, 'page.tsx'))
    const originals = files.map((file) => readFileSync(file, 'utf8'))
    const imports = ['identity/services/identity', 'articles/services/articles']
    files.forEach((file, i) =>
      writeFileSync(
        file,
        originals[i] +
          `\nimport { IdentityApi as testApi } from 'virtual:sleek/rpc'\nimport '../../../modules/${imports[i]}'\n`,
      ),
    )
    const { server, events } = await tooling(dir)
    const open = browser(events)
    open.start()
    open.fail('pending browser failure')
    const snapshots: Array<{ session: string; revision: number; findings: unknown[] }> = []
    events.on('broadcast', (event, data) => {
      if (event === 'sleek:checks') snapshots.push(data)
    })
    for (let i = 0; i <= 2; i++) {
      await vi.waitFor(() => expect(snapshots).toHaveLength(i + 1), { timeout: 35000 })
      const fresh = browser(events)
      fresh.start()
      for (const page of [open, fresh]) {
        expect(page.links()).toHaveLength(2 - i)
        page.editors.length = 0
        page.links().forEach((link) => link.click())
        for (let j = i; j < files.length; j++) {
          expect(page.text()).toContain(imports[j])
          expect(
            page.editors.some((target) =>
              target.startsWith(files[j] + ':' + (originals[j].split('\n').length + 2) + ':'),
            ),
          ).toBe(true)
        }
      }
      expect(open.text()).toContain('pending browser failure')
      if (i < 2) {
        writeFileSync(files[i], originals[i])
        server.watcher.emit('change', files[i])
      }
    }
    open.hot.emit('sleek:checks', snapshots[0])
    expect(open.links()).toHaveLength(0)
    open.hot.emit('vite:ws:disconnect')
    events.removeAllListeners('sleek:checks:ready')
    events.on('sleek:checks:ready', ({ token }, client) =>
      client.send('sleek:checks', { ...snapshots[0], session: 'new', token }),
    )
    open.hot.emit('vite:ws:connect')
    open.hot.emit('sleek:checks', snapshots[2])
    expect(open.links()).toHaveLength(2)
    open.w.document.dispatchEvent(new open.w.KeyboardEvent('keydown', { key: 'Escape' }))
    expect(open.text()).toBe('')
    open.fail('next error')
    expect(open.links()).toHaveLength(2)
    expect(open.text()).not.toContain('pending browser failure')
  },
)

const inject = (dir: string, name: string, before: string, code: string) => {
  const file = join(dir, name)
  const source = readFileSync(file, 'utf8')
  expect(source).toContain(before)
  writeFileSync(file, source.replace(before, code + '\n  ' + before))
}

it('streams one inert failure to the affected dev document, before or after module startup', async () => {
  const { SESSION } = await import('../server')
  const { globalArticles } = await import('../app/_home')
  const { server } = await tooling(copy(false))
  const stored: string[] = []
  let reads = 0
  const app = start({
    pageCache: {
      sessions: [SESSION],
      stale: 30,
      cache: Effect.map(Cache, (store) => ({
        ...store,
        pageVersions: {
          ...store.pageVersions!,
          read(key, tags) {
            reads++
            return store.pageVersions!.read(key, tags)
          },
          commit(key, revision, copy, owner) {
            stored.push(copy.value)
            return store.pageVersions!.commit(key, revision, copy, owner)
          },
        },
      })),
    },
  })
  const middleware = devMiddleware(
    async () => app,
    async () => '<html><body><div id="app"></div></body></html>',
    () => false,
  )
  const web = http((req, res) => middleware(req, res, () => res.end()))
  web.listen(0, '127.0.0.1')
  await once(web, 'listening')
  cleanup.push(() => {
    web.closeAllConnections()
    web.close()
  })
  const address = web.address()
  if (!address || typeof address === 'string') throw new Error('No loopback port')
  const base = `http://127.0.0.1:${address.port}`
  const register = async (username: string) => {
    const response = await app.fetch(
      new Request(base + '/_sleek/fn/IdentityApi.register', {
        method: 'POST',
        headers: { origin: base, 'content-type': 'application/json' },
        body: JSON.stringify({ username, email: username + '@x.io', password: 'secret12' }),
      }),
    )
    const cookie = response.headers.getSetCookie()[0]?.split(';')[0]
    expect(cookie).toBeTruthy()
    return cookie!
  }
  const ada = await register('overlayada'),
    ben = await register('overlayben')
  const visit = (path: string, cookie = '') =>
    fetch(base + path, { headers: { accept: 'text/html', cookie }, redirect: 'manual' })
  const checkVisitors = async (changed = false) => {
    for (const [cookie, name] of [
      [ada, 'overlayada'],
      [ben, 'overlayben'],
      ['', ''],
      ['', ''],
    ] as const) {
      const before = reads
      const response = await visit('/', cookie)
      expect(reads - before).toBe(cookie ? 0 : 1)
      if (cookie) expect(response.headers.get('cache-control')).toBe('private, no-store')
      const html = await response.text()
      expect(html).not.toMatch(/data-sleek-dev|feed-secret/)
      expect(html.includes('/article/overlay-revalidation')).toBe(changed)
      const transfer = JSON.parse(/data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(html)![1]).transfer
      expect(transfer.loaders['["viewer","/"]']?.username ?? '').toBe(name)
    }
  }
  await checkVisitors()
  const first = globalArticles.first
  const original = first.load
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  cleanup.push(() => {
    release()
    Object.assign(first, { load: original })
  })
  const failure = new Error('feed-secret </template><script>alert(1)</script> &amp;')
  const fix = vi.spyOn(server, 'ssrFixStacktrace').mockImplementation((e) => {
    e.stack = `at feed (${server.config.root}/app/_feed.tsx:40:9)`
  })
  Object.assign(first, {
    load: Effect.andThen(
      Effect.promise(() => gate),
      Effect.die(failure),
    ),
  })
  const response = await visit('/', ada)
  expect(response.status).toBe(200)
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let body = ''
  while (!body.includes('Loading…')) {
    const part = await reader.read()
    expect(part.done).toBe(false)
    body += part.value
  }
  expect(body).not.toContain('feed-secret')
  Object.assign(first, { load: original })
  const other = browser()
  other.start()
  release()
  for (let part = await reader.read(); !part.done; part = await reader.read()) body += part.value
  expect(body).toContain('feed-error')
  expect(body).not.toContain('<script>alert')
  expect(body.match(/<template data-sleek-dev/g)).toHaveLength(1)
  expect(fix).toHaveBeenCalledOnce()
  const marker = body.match(/<template data-sleek-dev[^>]*>.*?<\/template>/s)![0]
  expect(body.indexOf(marker)).toBeLessThan(body.indexOf('</body>'))
  for (const early of [false, true]) {
    const page = browser(undefined, early ? marker : '')
    page.start()
    if (!early) page.w.document.body.insertAdjacentHTML('beforeend', marker)
    await vi.waitFor(() => expect(page.text()).toContain(failure.message))
    expect(page.w.document.querySelector('template[data-sleek-dev]')).toBeNull()
    expect(page.links()).toHaveLength(1)
    page.links()[0].click()
    expect(page.editors).toEqual([server.config.root + '/app/_feed.tsx:40:9'])
    page.w.dispatchEvent(new page.w.Event('pagehide'))
    page.w.document.body.insertAdjacentHTML('beforeend', marker)
    await Promise.resolve()
    expect(page.text()).toBe('')
  }
  expect(other.text()).toBe('')
  const missing = await visit('/article/absent')
  expect(missing.status).toBe(404)
  expect(await missing.text()).not.toContain('data-sleek-dev')
  const settings = await visit('/settings')
  expect([settings.status, settings.headers.get('location')]).toEqual([302, '/login'])
  expect(await settings.text()).not.toContain('data-sleek-dev')
  const published = await app.fetch(
    new Request(base + '/_sleek/fn/ArticlesApi.create', {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json', cookie: ada },
      body: JSON.stringify({ title: 'Overlay revalidation', description: 'd', body: 'b' }),
    }),
  )
  expect((await published.json())._tag).toBe('Success')
  await checkVisitors(true)
  expect(stored).toHaveLength(2)
  for (const value of stored) {
    expect(value).not.toMatch(/data-sleek-dev|feed-secret|overlayada@x.io|overlayben@x.io/)
    const html = JSON.parse(value).body
    const payload = JSON.parse(/data-sleek-hydrate[^>]*>(.*?)<\/script>/s.exec(html)![1])
    expect(payload.transfer.loaders['["viewer","/"]']).toBeNull()
  }
})

it(
  'keeps diagnostics out of standalone headers, chunks, hydration and client assets',
  { timeout: 180000 },
  async () => {
    const dir = copy()
    inject(
      dir,
      'middleware.ts',
      'const decided = locale',
      `if (request.headers.has('x-fault')) return yield* Effect.die(new Error('overlay-secret-initial'))`,
    )
    inject(
      dir,
      'modules/articles/services/articles.ts',
      'const selection = this.articles.selectArticles(',
      `yield* Effect.sleep(100)\n  yield* Effect.die(new Error('overlay-secret-late'))`,
    )
    execFileSync(join(dir, 'node_modules/.bin/sleekstack'), ['build'], { cwd: dir, timeout: 150000 })
    const child = spawn(process.execPath, ['dist/server/index.js'], {
      cwd: dir,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: '0',
        CONDUIT_DB: join(dir, 'db'),
        CONDUIT_SECRET: 'test-secret',
        SLEEK_JOBS_WORKER: 'false',
      },
    })
    const closed = once(child, 'close')
    cleanup.push(() => {
      child.kill()
      return closed
    })
    let log = ''
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (chunk) => {
        log += chunk
      })
    await vi.waitFor(() => expect(log).toMatch(/port: (\d+)/), { timeout: 10000 })
    const base = 'http://127.0.0.1:' + /port: (\d+)/.exec(log)![1]
    const clean = (data: string) =>
      expect(
        /overlay-secret|data-sleek-dev|sleek:checks|sleek:map|vite-error-overlay|@vite\/client|__open-in-editor|\n\s+at .*:\d+:\d+|middleware\.ts:\d+/.test(
          data,
        ) || data.includes(dir),
      ).toBe(false)
    const inspect = async (headers: Record<string, string>, path = '/login') => {
      const res = await fetch(base + path, { headers: { accept: 'text/html', ...headers } })
      clean(JSON.stringify([...res.headers]))
      const chunks: Buffer[] = []
      for await (const chunk of res.body!) {
        chunks.push(Buffer.from(chunk))
        clean(Buffer.from(chunk).toString())
      }
      const html = Buffer.concat(chunks).toString()
      clean(html)
      return { status: res.status, html }
    }
    expect((await inspect({})).html).toContain('data-sleek-hydrate')
    expect((await inspect({ 'x-fault': '1' })).status).toBe(500)
    expect(log).toContain('overlay-secret-initial')
    const late = await inspect({ cookie: 'conduit_session=expired' }, '/')
    expect(late.status).toBe(200)
    expect(late.html).toMatch(/Loading….*feed-error.*Try again/s)
    const assets = join(dir, 'dist/client/assets')
    for (const file of readdirSync(assets)) if (file.endsWith('.js')) clean(readFileSync(join(assets, file), 'utf8'))
  },
)

it('ignores malformed snapshots and delayed mapping replies after dismissal', () => {
  const events = new EventEmitter()
  events.on('sleek:checks:ready', ({ token }, client) =>
    client.send('sleek:checks', { token, session: 'a', revision: 1, findings: [] }),
  )
  const page = browser(events)
  page.start()
  page.fail('before')
  page.hot.emit('sleek:checks', { session: 'a', revision: 2, findings: [null] })
  expect(page.text()).toContain('before')
  page.w.document.dispatchEvent(new page.w.KeyboardEvent('keydown', { key: 'Escape' }))
  page.hot.emit('sleek:mapped', { id: 1, loc: { file: '/app/a.ts', line: 3, column: 5 } })
  expect(page.text()).toBe('')
})

it('keeps independent failures as text until the document closes', () => {
  const page = browser()
  page.start()
  page.fail('<b>first</b>')
  page.fail('second')
  expect(page.text()).toContain('<b>first</b>')
  expect(page.text()).toContain('second')
  // Vite reloads on the first update if a vite-error-overlay is still attached.
  page.hot.emit('vite:beforeUpdate')
  expect(page.text()).toBe('')
  page.hot.emit('vite:afterUpdate')
  expect(page.text()).toContain('second')
  page.w.document.dispatchEvent(new page.w.KeyboardEvent('keydown', { key: 'Escape' }))
  page.fail('new failure')
  expect(page.text()).not.toContain('second')
  page.w.dispatchEvent(new page.w.Event('pagehide'))
  page.fail('closed')
  expect(page.text()).toBe('')
})
