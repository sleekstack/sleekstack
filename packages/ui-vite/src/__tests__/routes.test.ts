import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { match } from '@sleekstack/router'
import { renderToString } from '@sleekstack/ui'
import { Layer } from 'effect'
import ts from 'typescript'
import { createServer, type ViteDevServer } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../routes.js'

let server: ViteDevServer | undefined
let base = ''
afterEach(async () => {
  await server?.close()
  fs.rmSync(base, { recursive: true, force: true })
})

/**
 * A dev server over a fresh root with app directory `files` (each exporting its own name, or its `contents` entry), in
 * `app` or, when `outside`, in a directory beside the root, watched for real. The root resolves this package's
 * dependencies (`@sleekstack/ui`, `@sleekstack/router`, `effect`).
 */
const serve = async (files: string[], { outside = false, contents = {} as Record<string, string> } = {}) => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ui-vite-routes-')))
  fs.symlinkSync(path.resolve(import.meta.dirname, '../../node_modules'), path.join(base, 'node_modules'))
  const root = path.join(base, 'root')
  const dir = outside ? path.join(base, 'routes') : path.join(root, 'app')
  const write = (file: string) => {
    const full = path.join(dir, file)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, contents[file] ?? `export default ${JSON.stringify(file)} as const\n`)
    return full
  }
  fs.mkdirSync(root)
  files.forEach(write)
  server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [routes(outside ? { appDir: '../routes' } : {})],
    server: { middlewareMode: true, hmr: false, ...(outside ? {} : { watch: null }) },
  })
  await server.pluginContainer.buildStart({})
  const reload = vi.spyOn(server.ws, 'send')
  const load = () => server!.ssrLoadModule('virtual:sleekstack/routes')
  return { server, dir, write, load, reload }
}

/** Type errors of `code` importing the route module, checked against the written declaration. */
const typeErrors = (dir: string, code: string) => {
  const consumer = path.join(dir, '..', 'consumer.ts')
  fs.writeFileSync(consumer, code)
  const program = ts.createProgram([consumer, path.join(dir, 'routes.gen.d.ts')], {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.Preserve,
    jsxImportSource: '@sleekstack/ui',
    allowImportingTsExtensions: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  })
  return ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
}

describe('routes()', () => {
  it('builds a route table the router matches, with a page per folder', async () => {
    const { load } = await serve([
      'page.ts',
      'users/page.ts',
      'users/[id]/page.ts',
      'users/new/page.tsx',
      'constructor/page.ts',
    ])
    const { table, pages } = await load()
    expect(table).toEqual({
      '/': '/',
      '/constructor': '/constructor',
      '/users': '/users',
      '/users/new': '/users/new',
      '/users/[id]': '/users/:id',
    })
    expect(Object.hasOwn(pages, '/constructor')).toBe(true)
    expect(Object.keys(pages['/users/[id]'])).toEqual(['render'])
    expect(match(table, '/users/42')).toMatchObject({ value: { name: '/users/[id]', params: { id: '42' } } })
    expect(match(table, '/users/new')).toMatchObject({ value: { name: '/users/new' } })
  })

  it('reads splat and group folders, in static, param, splat order', async () => {
    const { load } = await serve([
      'files/[...path]/page.ts',
      'users/[id]/page.ts',
      'users/page.ts',
      'users/new/page.ts',
      '(auth)/login/page.ts',
      '(auth)/(inner)/page.ts',
    ])
    const { table } = await load()
    expect(Object.entries(table)).toEqual([
      ['/(auth)/(inner)', '/'],
      ['/files/[...path]', '/files/*path'],
      ['/(auth)/login', '/login'],
      ['/users', '/users'],
      ['/users/new', '/users/new'],
      ['/users/[id]', '/users/:id'],
    ])
    expect(match(table, '/users')).toMatchObject({ value: { name: '/users' } })
    expect(match(table, '/users/7')).toMatchObject({ value: { name: '/users/[id]' } })
    expect(match(table, '/files/a/b')).toMatchObject({ value: { name: '/files/[...path]', params: { path: 'a/b' } } })
    expect(match(table, '/login')).toMatchObject({ value: { name: '/(auth)/login' } })
  })

  it('leaves out colocated files and _ folders', async () => {
    const { dir, load } = await serve([
      'page.ts',
      'helper.ts',
      '_lib/page.ts',
      'users/row.tsx',
      'users/_parts/[id]/page.ts',
    ])
    const { table, pages } = await load()
    expect(table).toEqual({ '/': '/' })
    expect(Object.keys(pages)).toEqual(['/'])
    expect(fs.readFileSync(path.join(dir, 'routes.gen.d.ts'), 'utf8')).not.toMatch(/helper|_lib|row|_parts/)
  })

  it('types the module with literal paths and each page', async () => {
    const { dir } = await serve(['page.ts', 'users/[id]/page.ts', 'files/[...path]/page.ts'])
    const code = `import { pages, table } from 'virtual:sleekstack/routes'
export const path: '/users/:id' = table['/users/[id]']
export const splat: '/files/*path' = table['/files/[...path]']
export const page: { readonly render: () => unknown } = pages['/users/[id]']
// For Link's code prefetch: present in the client, absent in SSR.
export const code: (() => Promise<unknown>) | undefined = pages['/users/[id]'].load
// @ts-expect-error a file without the export gives no key
pages['/users/[id]'].loaders
// @ts-expect-error no such route
table['/users']
`
    expect(typeErrors(dir, code)).toEqual([])
  })

  it('updates the module and its types on page add and remove, without a restart', async () => {
    const { dir, write, load, reload } = await serve(['page.ts'], { outside: true })
    expect((await load()).table).toEqual({ '/': '/' })
    const about = write('about/page.ts')
    await vi.waitFor(async () => expect((await load()).table).toEqual({ '/': '/', '/about': '/about' }), 5000)
    expect(reload).toHaveBeenCalledWith({ type: 'full-reload' })
    expect(fs.readFileSync(path.join(dir, 'routes.gen.d.ts'), 'utf8')).toContain('"/about": "/about"')
    fs.rmSync(about)
    await vi.waitFor(async () => expect((await load()).table).toEqual({ '/': '/' }), 5000)
  })

  /** A page component: its default export renders `<h1>{text}</h1>`. */
  const component = (text: string) =>
    `import { jsx } from '@sleekstack/ui/jsx-runtime'\nexport default () => jsx('h1', { children: ${JSON.stringify(text)} })\n`
  const render = (view: () => unknown) => renderToString(view() as never, { layer: Layer.empty })

  it("makes each page file a Page from its default, loaders and fallback exports, and not-found's notFound", async () => {
    const { load } = await serve(['page.ts', 'users/[id]/page.ts', 'not-found.ts'], {
      contents: {
        'page.ts': component('home'),
        'users/[id]/page.ts': `${component('user')}export const loaders = []\nexport const fallback = 'wait'\n`,
        'not-found.ts': component('nope'),
      },
    })
    const routes = await load()
    const { table, pages, notFound } = routes
    expect(Object.keys(pages['/'])).toEqual(['render'])
    expect(Object.keys(pages['/users/[id]'])).toEqual(['render', 'loaders', 'fallback'])
    expect(pages['/users/[id]']).toMatchObject({ loaders: [], fallback: 'wait' })
    expect(await render(pages['/'].render)).toContain('<h1>home</h1>')
    expect(await render(pages['/users/[id]'].render)).toContain('<h1>user</h1>')
    expect(await render(notFound)).toContain('<h1>nope</h1>')
    expect(table).toEqual({ '/': '/', '/users/[id]': '/users/:id' })
  })

  it('exports no notFound without a not-found file, and importing it is a type error', async () => {
    const { dir, load } = await serve(['page.ts'])
    expect('notFound' in (await load())).toBe(false)
    const code = `// @ts-expect-error no not-found file
import { notFound } from 'virtual:sleekstack/routes'
`
    expect(typeErrors(dir, code)).toEqual([])
  })

  it('types router({ table, pages, notFound }) from the module as a hand-written router', async () => {
    const files = ['page.tsx', 'users/[id]/page.ts', 'not-found.ts']
    const { dir } = await serve(files, {
      contents: {
        'page.tsx': component('home'),
        'users/[id]/page.ts': `import { loader } from '@sleekstack/router'
import { Context, Effect, Schema } from 'effect'
export class Db extends Context.Service<Db, { readonly name: string }>()('Db') {}
export const loaders = [loader('user', Schema.String, Db.pipe(Effect.map((db) => db.name)))]
${component('user')}`,
        'not-found.ts': component('nope'),
      },
    })
    const code = `import { router, type Router } from '@sleekstack/router'
import { notFound, pages, table } from 'virtual:sleekstack/routes'
import Index from './app/page.tsx'
import User, { loaders, type Db } from './app/users/[id]/page.ts'
import NotFound from './app/not-found.ts'
import { jsx } from '@sleekstack/ui/jsx-runtime'

type Needs<T> = T extends Router<any, infer R> ? R : never
const app = router({ table, pages, notFound })
const hand = router({
  table,
  pages: { '/': { render: () => jsx(Index, {}) }, '/users/[id]': { render: () => jsx(User, {}), loaders } },
  notFound: () => jsx(NotFound, {}),
})
export const same: [Needs<typeof app>, Needs<typeof hand>] = [null as unknown as Needs<typeof hand>, null as unknown as Needs<typeof app>]
export const db: Db = null as unknown as Needs<typeof app>
export const needs: Needs<typeof app> = null as unknown as Db
`
    expect(typeErrors(dir, code)).toEqual([])
    const declaration = fs.readFileSync(path.join(dir, 'routes.gen.d.ts'), 'utf8')
    expect(declaration).not.toMatch(/^\s*(import|export) .*from/m)
    // notFound names its module, as pages do, so `sleekstack check` reads not-found through the declaration.
    expect(declaration).toContain('export const notFound: Page<typeof import("./not-found.ts")>["render"]')
  })

  /** A layout: its default export wraps `children` in `<tag>`, plus `extra` source lines. */
  const layout = (tag: string, extra = '') =>
    `import { jsx, type Child } from '@sleekstack/ui/jsx-runtime'\n${extra}export default ({ children }: { children: Child }) => jsx(${JSON.stringify(tag)}, { children })\n`
  const shared = `import { shared } from '../../_shared.ts'\nexport const loaders = [shared]\n`

  it('wraps each page in its folder chain of layouts, outer first, merging their loaders once each', async () => {
    const { server, load } = await serve(
      ['_shared.ts', 'layout.ts', '(g)/layout.ts', '(g)/a/page.ts', 'b/page.ts', 'admin/layout.ts', 'admin/x/page.ts'],
      {
        contents: {
          '_shared.ts': `import { loader, redirect } from '@sleekstack/router'
import { Effect, Schema } from 'effect'
export const shared = loader('shared', Schema.String, Effect.succeed('s'))
export const guard = loader('guard', Schema.String, redirect('/b'))
`,
          'layout.ts': layout('main', `import { shared } from './_shared.ts'\nexport const loaders = [shared]\n`),
          '(g)/layout.ts': layout('section'),
          '(g)/a/page.ts': `${component('a')}${shared}`,
          'b/page.ts': component('b'),
          'admin/layout.ts': layout('nav', `import { guard } from '../_shared.ts'\nexport const loaders = [guard]\n`),
          'admin/x/page.ts': component('x'),
        },
      },
    )
    const { table, pages } = await load()
    // The router the pages import, so its Redirect is the one `handle` answers.
    const { handle, router } = await server.ssrLoadModule('@sleekstack/router')
    const app = router({ table, pages, notFound: () => component('nope') as never })
    const get = async (p: string) => {
      const res = await handle(app, new Request(`http://x.test${p}`))
      return { status: res.status, location: res.headers.get('location'), body: await res.text() }
    }
    expect(await get('/a')).toMatchObject({
      status: 200,
      body: expect.stringContaining('<main><section><h1>a</h1></section></main>'),
    })
    expect(await get('/b')).toMatchObject({ status: 200, body: expect.stringContaining('<main><h1>b</h1></main>') })
    expect(pages['/(g)/a'].loaders.map((l: { key: string }) => l.key)).toEqual(['shared'])
    expect(pages['/admin/x'].loaders.map((l: { key: string }) => l.key)).toEqual(['shared', 'guard'])
    expect(Object.keys(pages['/b'])).toEqual(['render', 'loaders'])
    // A layout guard redirects every page below it.
    expect(await get('/admin/x')).toMatchObject({ status: 302, location: '/b' })
  })

  it('gives each client page only a load that imports its file and layouts; SSR imports them eagerly', async () => {
    const { server, dir, load } = await serve(['layout.ts', 'page.ts', 'users/[id]/page.ts', 'not-found.ts'], {
      contents: {
        'layout.ts': layout('main'),
        'page.ts': component('home'),
        'users/[id]/page.ts': `${component('user')}export const loaders = []\nexport const fallback = 'wait'\n`,
        'not-found.ts': component('nope'),
      },
    })
    const result = await server.environments.client.pluginContainer.load('\0virtual:sleekstack/routes')
    const code = typeof result === 'string' ? result : result!.code
    expect(code).not.toMatch(/^import .*(page|layout)\.ts/m)
    for (const f of ['page.ts', 'users/[id]/page.ts', 'layout.ts'])
      expect(code).toContain(`import(${JSON.stringify(path.join(dir, f))})`)
    // The client module run as it is: each page is `{ load }` until loaded, then the same Page as in SSR.
    fs.writeFileSync(path.join(dir, '..', 'client-routes.js'), code)
    const client = await server.ssrLoadModule(path.join(dir, '..', 'client-routes.js'))
    expect(Object.keys(client.pages['/'])).toEqual(['load'])
    const user = await client.pages['/users/[id]'].load()
    expect(Object.keys(user)).toEqual(['render', 'loaders', 'fallback'])
    expect(await render(user.render)).toContain('<main><h1>user</h1></main>')
    expect(await render(client.notFound)).toContain('<h1>nope</h1>')
    const { pages } = await load()
    expect(Object.keys(pages['/'])).toEqual(['render'])
    expect(await render(pages['/'].render)).toContain('<main><h1>home</h1></main>')
  })

  it('orders inherited and deeper Loading pages in eager and lazy code', async () => {
    const contents = {
      'layout.ts': layout('main'),
      'loading.ts': component('outer'),
      'a/page.ts': component('a'),
      'a/b/layout.ts': layout('section'),
      'a/b/loading.ts': component('inner'),
      'a/b/page.ts': component('b'),
    }
    const { server, dir, load } = await serve(Object.keys(contents), { contents })
    const result = await server.environments.client.pluginContainer.load('\0virtual:sleekstack/routes')
    const file = path.join(dir, '..', 'client-routes.js')
    fs.writeFileSync(file, typeof result === 'string' ? result : result!.code)
    for (const { pages } of [await load(), await server.ssrLoadModule(file)]) {
      const page = async (name: string) => pages[name].load?.() ?? pages[name]
      const a = (await page('/a')).chain.wraps
      const b = (await page('/a/b')).chain.wraps
      expect(b.map((w: { kind: string }) => w.kind)).toEqual(['layout', 'loading', 'layout', 'loading'])
      expect(a.map((w: { id: object }) => w.id)).toEqual([b[0].id, b[1].id])
      expect(await render(a[1].fallback)).toContain('outer')
      expect(await render(b[3].fallback)).toContain('inner')
    }
  })

  it('leaves notFound unwrapped and ignores a layout under a _ folder', async () => {
    const { dir, load } = await serve(['layout.ts', 'page.ts', 'not-found.ts', '_lib/layout.ts'], {
      contents: {
        'layout.ts': layout('main'),
        'page.ts': component('home'),
        'not-found.ts': component('nope'),
        '_lib/layout.ts': 'export {}\n',
      },
    })
    const { pages, notFound } = await load()
    expect(await render(pages['/'].render)).toContain('<main><h1>home</h1></main>')
    const missing = await render(notFound)
    expect(missing).toContain('<h1>nope</h1>')
    expect(missing).not.toContain('<main>')
    expect(fs.readFileSync(path.join(dir, 'routes.gen.d.ts'), 'utf8')).not.toContain('_lib')
  })

  it("wraps pages in their folders' loading and error files under the layout, and all of them in global-error", async () => {
    const fails = (tag: string) =>
      `import { Effect } from 'effect'\nexport default () => Effect.fail(${JSON.stringify(tag)})\n`
    const shows = (tag: string) =>
      `import { jsx } from '@sleekstack/ui/jsx-runtime'\nexport default ({ error }: { error: unknown }) => jsx('p', { children: ${JSON.stringify(tag)} + String(error) })\n`
    const { server, load } = await serve(
      [
        'layout.ts',
        'global-error.ts',
        'page.ts',
        'a/layout.ts',
        'a/loading.ts',
        'a/error.ts',
        'a/page.ts',
        'a/b/page.ts',
      ],
      {
        contents: {
          'layout.ts': layout('main'),
          'global-error.ts': shows('global '),
          'page.ts': fails('root'),
          'a/layout.ts': layout('section'),
          'a/loading.ts': component('wait'),
          'a/error.ts': shows('a '),
          'a/page.ts': `${component('a')}export const loaders = []\n`,
          'a/b/page.ts': fails('deep'),
        },
      },
    )
    const { table, pages } = await load()
    const { handle, router } = await server.ssrLoadModule('@sleekstack/router')
    const app = router({ table, pages, notFound: () => component('nope') as never })
    const body = async (p: string) => {
      const html = await (await handle(app, new Request(`http://x.test${p}`))).text()
      if (p === '/a') expect(html.match(/<sleek-reactive /g)).toHaveLength(2)
      return html.replace(/<\/?sleek-reactive[^>]*>/g, '')
    }
    expect(await body('/a')).toContain('<main><section><h1>a</h1></section></main>')
    // Under a loading file, a page's own loaders are deferred: the server streams it.
    expect([pages['/a'].deferred, pages['/a/b'].deferred]).toEqual([[], undefined])
    // The nearest error file renders inside its folder's layout; the root page has only global-error, outside main.
    expect(await body('/a/b')).toContain('<main><section><p>a deep</p></section></main>')
    expect(await body('/')).toBe('<p>global root</p>')
  })

  it("renders the layouts' and the page's metadata, the page's winning, into handle's head header", async () => {
    const meta = (m: object) => `export const metadata = ${JSON.stringify(m)}\n`
    const { server, load } = await serve(['layout.ts', 'page.ts', 'about/page.ts'], {
      contents: {
        'layout.ts': `${layout('main')}${meta({ title: 'Site', description: 'All of it' })}`,
        'page.ts': component('home'),
        'about/page.ts': `${component('about')}import { Effect } from 'effect'\nexport const metadata = Effect.succeed({ title: 'About', canonical: '/about', openGraph: { type: 'website' } })\n`,
      },
    })
    const { table, pages } = await load()
    const { handle, router, HEAD_HEADER } = await server.ssrLoadModule('@sleekstack/router')
    const app = router({ table, pages, notFound: () => component('nope') as never })
    const head = async (p: string) =>
      decodeURIComponent((await handle(app, new Request(`http://x.test${p}`))).headers.get(HEAD_HEADER) ?? '')
    expect(await head('/')).toBe('<title>Site</title><meta name="description" content="All of it">')
    expect(await head('/about')).toBe(
      '<title>About</title><meta name="description" content="All of it"><link rel="canonical" href="http://x.test/about">' +
        // Open Graph defaults come from the page's own metadata, not its layouts'; og:url from its canonical URL.
        '<meta property="og:title" content="About"><meta property="og:type" content="website">' +
        '<meta property="og:url" content="http://x.test/about">',
    )
  })

  it('reads [[...splat]] as an optional splat; a slot folder gives its layout a prop and its intercepting pages', async () => {
    const { server, dir, load } = await serve(
      [
        'docs/[[...slug]]/page.ts',
        '(feed)/layout.ts',
        '(feed)/page.ts',
        '(feed)/@modal/default.ts',
        '(feed)/@modal/(.)post/[id]/page.ts',
        '(feed)/@modal/(...)about/page.ts',
        'post/[id]/page.ts',
      ],
      {
        contents: {
          'docs/[[...slug]]/page.ts': component('docs'),
          '(feed)/layout.ts': `import { jsx, type Child } from '@sleekstack/ui/jsx-runtime'\nexport default ({ children, modal }: { children: Child; modal: Child }) => jsx('main', { children: [children, jsx('aside', { children: modal })] })\n`,
          '(feed)/page.ts': component('feed'),
          '(feed)/@modal/default.ts': component('no modal'),
          '(feed)/@modal/(.)post/[id]/page.ts': component('modal post'),
          '(feed)/@modal/(...)about/page.ts': component('modal about'),
          'post/[id]/page.ts': component('post'),
        },
      },
    )
    const result = await server.environments.client.pluginContainer.load('\0virtual:sleekstack/routes')
    const file = path.join(dir, '..', 'client-routes.js')
    fs.writeFileSync(file, typeof result === 'string' ? result : result!.code)
    for (const { table, pages, intercepts } of [await load(), await server.ssrLoadModule(file)]) {
      expect(Object.keys(pages).sort()).toEqual(['/(feed)', '/docs/[[...slug]]', '/post/[id]'])
      expect(Object.keys(table)).toEqual(Object.keys(pages))
      expect(table['/docs/[[...slug]]']).toBe('/docs/*slug?')
      const { match } = await server.ssrLoadModule('@sleekstack/router')
      expect(match(table, '/docs').value.name).toBe('/docs/[[...slug]]')
      // The slot's default fills the layout's `modal` prop when nothing intercepts.
      expect(await render(((await pages['/(feed)'].load?.()) ?? pages['/(feed)']).render)).toContain(
        '<main><h1>feed</h1><aside><h1>no modal</h1></aside></main>',
      )
      expect(intercepts.map(({ owner }: Record<string, string>) => owner)).toEqual([
        '(feed)/layout.ts',
        '(feed)/layout.ts',
      ])
      expect(intercepts.map(({ path, under, slot }: Record<string, string>) => [path, under, slot])).toEqual([
        ['/about', '/(feed)', 'modal'],
        ['/post/:id', '/(feed)', 'modal'],
      ])
      expect(await render((await intercepts[1].page.load()).render)).toContain('<h1>modal post</h1>')
    }
  })

  it('orders Slot candidates per owner without publishing routes in either build', async () => {
    const root = '(shop)/store'
    const contents = {
      [`${root}/layout.ts`]: layout('main'),
      [`${root}/loading.ts`]: component('loading'),
      [`${root}/page.ts`]: component('store'),
      [`${root}/@side/[...all]/page.ts`]: component('all'),
      [`${root}/@side/[id]/page.ts`]: component('id'),
      [`${root}/@side/new/page.ts`]: component('new'),
      [`${root}/@side/_private/page.ts`]: 'export const loaders = []',
    }
    const { server, dir, load, write } = await serve(Object.keys(contents), { contents })
    const result = await server.environments.client.pluginContainer.load('\0virtual:sleekstack/routes')
    const file = path.join(dir, '..', 'client-routes.js')
    fs.writeFileSync(file, typeof result === 'string' ? result : result!.code)
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/import \* as \w+ from ".*@side\//)
    for (const { table, pages, intercepts } of [await load(), await server.ssrLoadModule(file)]) {
      expect(table).toEqual({ '/(shop)/store': '/store' })
      expect(Object.keys(pages)).toEqual(Object.keys(table))
      expect(intercepts).toEqual([])
      const page = pages['/(shop)/store']
      const [[name, fallback, owner, candidates]] = ((await page.load?.()) ?? page).chain.wraps[0].slots
      expect([name, fallback, owner]).toEqual(['side', undefined, '(shop)/store/layout.ts'])
      expect(candidates.map((c: { path: string }) => c.path)).toEqual(['/store/new', '/store/:id', '/store/*all'])
      expect(await render(candidates[0].component)).toContain('new')
    }
    const declaration = () => fs.readFileSync(path.join(dir, 'routes.gen.d.ts'), 'utf8')
    expect(declaration()).toContain('@side/[id]/page.ts')
    expect(declaration()).not.toContain('_private')
    const added = write(`${root}/@side/sale/page.ts`)
    server.watcher.emit('add', added)
    expect(declaration()).toContain('/store/sale')
    fs.unlinkSync(added)
    server.watcher.emit('unlink', added)
    expect(declaration()).not.toContain('/store/sale')
  })

  it.each(['loaders', 'metadata', 'fallback', 'revalidate', 'staticParams'])('rejects Slot export %s', async (key) => {
    const file = '@side/x/page.ts'
    const { load } = await serve(['layout.ts', 'page.ts', file], {
      contents: { [file]: `${component('x')}\nexport const ${key} = 1` },
    })
    await expect(load()).rejects.toThrow(new RegExp(`@side/x/page.ts.*${key}`))
  })

  it.each([
    [
      'equivalent Slot patterns',
      ['layout.ts', 'page.ts', '@modal/[id]/page.ts', '@modal/[slug]/page.ts'],
      'both give path',
    ],
    ['a Slot candidate with no layout', ['page.ts', '@modal/x/page.ts'], 'needs a layout file beside it'],
    ['a slot with no layout beside it', ['page.ts', 'a/@modal/default.ts'], 'needs a layout file beside it'],
  ])('reports %s naming the file', async (_, files, message) => {
    const { load } = await serve(files, { contents: { 'layout.ts': layout('main') } })
    const error: Error = await load().then(
      () => new Error('loaded'),
      (e: Error) => e,
    )
    expect(error.message).toContain(message)
  })

  it.each([['a nested global-error', 'a/global-error.ts', "belongs at the app directory's root"]])(
    'reports %s naming the file',
    async (_, file, message) => {
      const { dir, load } = await serve(['page.ts', file], { contents: { [file]: 'export default 1\n' } })
      const error: Error = await load().then(
        () => new Error('loaded'),
        (e: Error) => e,
      )
      expect(error.message).toContain(`${path.join(dir, file)}: a global-error file ${message}`)
    },
  )

  it("types each page with its layouts' loaders, so router() infers what they need", async () => {
    const { dir } = await serve(['layout.ts', 'users/[id]/page.ts', 'about/page.ts'], {
      contents: {
        'layout.ts': `import { loader } from '@sleekstack/router'
import { Context, Effect, Schema } from 'effect'
export class Db extends Context.Service<Db, { readonly name: string }>()('Db') {}
export const loaders = [loader('user', Schema.String, Db.pipe(Effect.map((db) => db.name)))]
${layout('main')}`,
        'users/[id]/page.ts': `import { loader } from '@sleekstack/router'
import { Context, Effect, Schema } from 'effect'
export class Clock extends Context.Service<Clock, number>()('Clock') {}
export const loaders = [loader('now', Schema.Number, Clock)]
${component('user')}`,
        'about/page.ts': component('about'),
      },
    })
    const code = `import { router, type Router } from '@sleekstack/router'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { pages, table } from 'virtual:sleekstack/routes'
import type { Db } from './app/layout.ts'
import type { Clock } from './app/users/[id]/page.ts'

type Needs<T> = T extends Router<any, infer R> ? R : never
const app = router({ table, pages, notFound: () => jsx('p', {}) })
export const needs: Needs<typeof app> = null as unknown as Db | Clock
export const exact: Db | Clock = null as unknown as Needs<typeof app>
export const about = pages['/about'].loaders
`
    expect(typeErrors(dir, code)).toEqual([])
    expect(fs.readFileSync(path.join(dir, 'routes.gen.d.ts'), 'utf8')).toContain(
      'readonly "/users/[id]": Page<typeof import("./users/[id]/page.ts"), [typeof import("./layout.ts")]>',
    )
  })

  it.each([
    ['a page with no default export', 'about/page.ts', 'export const loaders = []'],
    ['a not-found with no default export', 'not-found.ts', 'export {}'],
    ['a layout with no default export', 'users/layout.ts', 'export {}'],
    ['a page with a type-only default interface', 'about/page.ts', 'export default interface About {}'],
    ['a page with a type-only default export', 'about/page.ts', 'interface About {}\nexport type { About as default }'],
    [
      'a page with a type-only default specifier',
      'about/page.ts',
      'interface About {}\nexport { type About as default }',
    ],
  ])('reports %s naming the file', async (_, file, code) => {
    const { dir, load } = await serve(['page.ts', file], { contents: { [file]: `${code}\n` } })
    const error: Error = await load().then(
      () => new Error('loaded'),
      (e: Error) => e,
    )
    expect(error.message).toContain(`${path.join(dir, file)} has no default export`)
  })

  it.each([
    ['an invalid folder', ['users/{id}/page.ts'], ['users/{id}/page.ts'], 'folder "{id}" is neither'],
    ['an optional folder', ['users/[[id]]/page.ts'], ['users/[[id]]/page.ts'], 'folder "[[id]]" is neither'],
    ['a misplaced splat', ['files/[...path]/raw/page.ts'], ['files/[...path]/raw/page.ts'], 'must be the last one'],
    [
      'two pages with one path through groups',
      ['(a)/x/page.ts', '(b)/x/page.ts'],
      ['(a)/x/page.ts', '(b)/x/page.ts'],
      'both give path /x',
    ],
    [
      'two page files in one folder',
      ['x/page.ts', 'x/page.tsx'],
      ['x/page.ts', 'x/page.tsx'],
      'both a page of one folder',
    ],
    ['a nested not-found', ['x/not-found.ts'], ['x/not-found.ts'], "belongs at the app directory's root"],
  ])('reports %s naming the files', async (_, files, bad, why) => {
    const { dir, load } = await serve(files)
    const error: Error = await load().then(
      () => new Error('loaded'),
      (e: Error) => e,
    )
    expect(error.message).toContain(why)
    for (const file of bad) expect(error.message).toContain(path.join(dir, file))
  })
})
