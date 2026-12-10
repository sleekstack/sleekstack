import * as fs from 'node:fs'
import * as path from 'node:path'
import { serverServices } from '@sleekstack/ui-vite'
import { build } from 'vite'
import { expect, it } from 'vitest'
import { routes } from '../vite.config'

// Layout of app/, as a Next.js app directory: a folder with a `page.tsx` is a route, `layout.tsx` wraps the pages below
// it, `not-found.tsx` (root only) is the 404 page, a `route.ts` is a Controller and `_defaults.ts` wraps the Controllers
// below it. Anything else is private: a `_` file or folder. Pages import modules only through their `index`, and never
// `app/api/`; `app/api/` is server code.
//
// Layout of src/ (modular clean architecture; dependencies point inward):
//   modules/<name>/   one per domain (identity, articles, comments), each with its own layers:
//     domain/           pure model: entities, Record Types, ports (service Tags); no UI framework
//     application/      use cases and UI state over the domain
//     infrastructure/   adapters for the module's ports; `infrastructure/index` exports its Layers
//     presentation/     the UI
//     index             the module's public API: all another module (or a page) may import
//   errors            the tagged domain error set, shared by every module and both server surfaces
//   shared/           what the pages share (loaders, form parts); import modules only through their `index`
//   layers            composition root: the only importer of the modules' `infrastructure`
//   app, main         composition roots for the UI
// Modules reach each other only through `index`, and only along MODULE_DEPS (no cycles).
// src/ is client code: it never imports `server/` or a Node built-in (`node:sqlite`, `node:crypto`, ...).
const MODULE_DEPS: Record<string, ReadonlyArray<string>> = {
  identity: [],
  articles: ['identity'],
  comments: ['identity', 'articles'],
}

interface Rule {
  /** Local module prefixes (`dir/` = anything in it, else exact) this file may import, besides the module rules below. */
  readonly local: ReadonlyArray<string>
  readonly packages: ReadonlyArray<string>
}
const UI = '@sleekstack/ui'
const ROUTES = 'virtual:sleekstack/routes'
// The generated Server Service Tags (the RPC Files under server/): client-safe.
const RPC = 'virtual:sleek/rpc'
const LAYERS = ['domain', 'application', 'infrastructure', 'presentation'] as const

const ruleOf = (mod: string): Rule | undefined => {
  const m = /^modules\/([^/]+)\/(.+)$/.exec(mod)
  if (m) {
    const [, , rest] = m as unknown as [string, string, string]
    if (rest === 'index') return { local: ['domain/', 'application/', 'presentation/'], packages: [] }
    const layer = rest.split('/')[0]
    // Record Types are domain: `@sleekstack/model`, and the generated client's error types for an adapter's failures.
    if (layer === 'domain')
      return { local: ['domain/', 'errors'], packages: ['effect', '@sleekstack/model', '@sleekstack/start/client'] }
    if (layer === 'application')
      return {
        local: ['domain/', 'application/', 'errors'],
        packages: [
          'effect',
          '@sleekstack/core',
          '@sleekstack/query',
          '@sleekstack/query/ui',
          '@sleekstack/start/client',
          UI,
        ],
      }
    if (layer === 'infrastructure')
      return { local: ['domain/', 'infrastructure/', 'errors'], packages: ['effect', RPC] }
    if (layer === 'presentation')
      return {
        local: ['domain/', 'application/', 'presentation/', 'errors'],
        packages: ['effect', '@sleekstack/core', '@sleekstack/router', UI, RPC],
      }
    return undefined
  }
  if (mod.startsWith('shared/'))
    return {
      local: ['shared/', 'errors'],
      packages: ['effect', '@sleekstack/core', '@sleekstack/model', '@sleekstack/router', UI, RPC],
    }
  if (mod.startsWith('app/api/'))
    return { local: ['app/api/', 'server/', 'errors'], packages: ['effect', '@sleekstack/start'] }
  if (mod.startsWith('app/'))
    return {
      local: ['app/', 'shared/', 'errors'],
      packages: [
        'effect',
        '@sleekstack/core',
        '@sleekstack/model',
        '@sleekstack/router',
        UI,
        '@sleekstack/ui/jsx-runtime',
        ROUTES,
        RPC,
      ],
    }
  const exact: Record<string, Rule> = {
    errors: { local: [], packages: ['effect'] },
    layers: { local: [], packages: ['effect', '@sleekstack/query/ui'] },
    app: { local: [], packages: [UI, '@sleekstack/router', ROUTES] },
    main: {
      local: ['app', 'layers'],
      packages: ['effect', '@sleekstack/core', '@sleekstack/router', 'virtual:sleek/server'],
    },
  }
  return exact[mod]
}
const allows = (list: ReadonlyArray<string>, target: string) =>
  list.some((l) => (l.endsWith('/') ? target.startsWith(l) : target === l))

const root = path.join(__dirname, '..')
const src = path.join(root, 'src')
const appDir = path.join(root, 'app')
const files = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? files(path.join(dir, e.name))
        : /\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts')
          ? [path.join(dir, e.name)]
          : [],
    )
/** A file's module name: relative to src/, or `app/...` and `server/...` for the app and server directories. */
const nameOf = (abs: string) => {
  const rel = path.relative(src, abs).split(path.sep).join('/')
  return rel.startsWith('../') ? path.relative(root, abs).split(path.sep).join('/') : rel
}
const moduleOf = (file: string) => nameOf(file).replace(/\.tsx?$/, '')
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g
const importsOf = (file: string): string[] => [...fs.readFileSync(file, 'utf8').matchAll(IMPORT)].map((m) => m[1]!)

/** An import's target as a module name (`nameOf`): a directory is its `index`. */
const resolve = (file: string, spec: string) => {
  const abs = path.resolve(path.dirname(file), spec)
  return fs.existsSync(abs) && fs.statSync(abs).isDirectory() ? `${nameOf(abs)}/index` : nameOf(abs)
}

/** What `file` (under src/ or app/) breaks by importing `specs`. */
const violationsOf = (file: string, specs: ReadonlyArray<string>): string[] => {
  const mod = moduleOf(file)
  const rule = ruleOf(mod)
  if (!rule) return [`${mod} has no rule`]
  const self = /^modules\/([^/]+)\//.exec(mod)?.[1]
  const violations: string[] = []
  for (const spec of specs) {
    if (!spec.startsWith('.')) {
      if (!rule.packages.includes(spec)) violations.push(`${mod} must not import "${spec}"`)
      continue
    }
    const target = resolve(file, spec)
    const other = /^modules\/([^/]+)\/(.*)$/.exec(target)
    if (other && other[1] !== self) {
      // Another module: its `index`, along MODULE_DEPS. Its `infrastructure` only from the `layers` root.
      const [, name, rest] = other as unknown as [string, string, string]
      if (mod === 'layers' && (rest === 'infrastructure/index' || rest === 'index')) continue
      if (rest !== 'index')
        violations.push(`${mod} must reach modules/${name} only through its index (imports ./${target})`)
      else if (!self && !mod.startsWith('shared/') && !mod.startsWith('app/') && mod !== 'app')
        violations.push(`${mod} must not import modules/${name}`)
      else if (self && !MODULE_DEPS[self]!.includes(name))
        violations.push(`modules/${self} must not depend on modules/${name}`)
      continue
    }
    // Within a module `./x/...` paths are module-relative.
    const local = self ? target.replace(`modules/${self}/`, '') : target
    if (!allows(rule.local, local) || (target.startsWith('app/api/') && !mod.startsWith('app/api/')))
      violations.push(`${mod} must not import ./${target}`)
  }
  return violations
}

/** A file under app/ that the app directory gives a meaning, by its path from app/. */
const SPECIAL = /^(?:(?:[^/]+\/)*(?:page\.tsx|layout\.tsx|route\.ts|_defaults\.ts)|not-found\.tsx|routes\.gen\.d\.ts)$/

it('app/ is a Next.js app directory, and routes live nowhere else', () => {
  const all = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? all(path.join(dir, e.name)) : [path.join(dir, e.name)]))
  const rel = (f: string) => path.relative(appDir, f).split(path.sep).join('/')
  // Private (`_`) files and folders hold what the pages share; `_defaults.ts` is the one reserved `_` name.
  const misplaced = all(appDir)
    .map(rel)
    .filter((f) => !SPECIAL.test(f) && !f.split('/').some((s) => s.startsWith('_')))
  expect(misplaced, 'files under app/ that are neither a page, layout, not-found, route nor private').toEqual([])
  const routeLike = [...all(src), ...all(path.join(root, 'server'))]
    .map((f) => path.relative(root, f).split(path.sep).join('/'))
    .filter((f) => /(^|\/)(page|layout|not-found|route)\.tsx?$|\.controller\.ts$|_defaults\.ts$/.test(f))
  expect(routeLike, 'pages and Controllers belong in app/').toEqual([])
})

it('every file under src/ and app/ has a rule, and every module has only the known layers', () => {
  const mods = [...files(src), ...files(appDir)].map(moduleOf)
  expect(mods.filter((m) => !ruleOf(m))).toEqual([])
  for (const name of Object.keys(MODULE_DEPS)) {
    const own = mods.filter((m) => m.startsWith(`modules/${name}/`))
    expect(own, name).toContain(`modules/${name}/index`)
    expect(
      own.filter((m) => m !== `modules/${name}/index` && !LAYERS.includes(m.split('/')[2] as (typeof LAYERS)[number])),
    ).toEqual([])
  }
  expect(
    fs.readdirSync(path.join(src, 'modules')).filter((n) => !(n in MODULE_DEPS)),
    'every module has a MODULE_DEPS entry',
  ).toEqual([])
})

it('files import only what their layer allows, and modules reach each other only through index', () => {
  expect([...files(src), ...files(appDir)].flatMap((file) => violationsOf(file, importsOf(file)))).toEqual([])
})

it('Record Types and their adapter Tags are domain, adapter Layers infrastructure, and only layers composes them', () => {
  const sources = files(src).map((f) => ({ mod: moduleOf(f), code: fs.readFileSync(f, 'utf8') }))
  // A module's file is placed by its layer, any other file by its own name.
  const placesOf = (pattern: RegExp) => [
    ...new Set(
      sources
        .filter((s) => pattern.test(s.code))
        .map((s) => /^modules\/[^/]+\/([^/]+)\//.exec(s.mod)?.[1] ?? s.mod)
        .sort(),
    ),
  ]
  expect({
    records: placesOf(/\bdefineRecord\(/),
    adapterTags: placesOf(/\bRecordAdapter</),
    adapterLayers: placesOf(/\bLayer\.\w+\(\s*\w+Adapter\b/),
    composedBy: placesOf(/\b\w+AdapterLive\b/),
  }).toEqual({
    records: ['domain'],
    adapterTags: ['domain'],
    adapterLayers: ['infrastructure'],
    composedBy: ['infrastructure', 'layers'],
  })
})

it('client code that imports server/ or a Node built-in is a violation', () => {
  const page = path.join(src, 'modules', 'identity', 'presentation', 'login.tsx')
  expect(violationsOf(page, ['../../../../server/db', 'node:sqlite', 'node:crypto'])).toEqual([
    'modules/identity/presentation/login must not import ./server/db',
    'modules/identity/presentation/login must not import "node:sqlite"',
    'modules/identity/presentation/login must not import "node:crypto"',
  ])
})

const pkg = (p: string) => path.join(__dirname, '../../../packages', p)
// The workspace packages as TypeScript source, so the build never reads a dist that another task is rebuilding.
const sourceAlias = [
  { find: /^@sleekstack\/(ui|core|model|query|router)$/, replacement: pkg('$1/src/index.ts') },
  { find: /^@sleekstack\/(ui|model|query|start)\/(.*)$/, replacement: pkg('$1/src/$2.ts') },
]

it('the client chunk holds no server module', { timeout: 60_000 }, async () => {
  // Strings only the server side holds: the `Db` Tag key and schema (server/db.ts), the password hash format and the dev
  // secret (server/crypto.ts).
  const serverOnly = ['realworld/server/Db', 'CREATE TABLE', 'scrypt$', 'conduit-dev-secret']
  const server = ['db.ts', 'crypto.ts'].map((f) => fs.readFileSync(path.join(__dirname, '../server', f), 'utf8')).join()
  for (const marker of serverOnly) expect(server).toContain(marker)
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [routes(), serverServices()],
    resolve: { alias: sourceAlias },
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, minify: true, lib: { entry: path.join(src, 'main.tsx'), formats: ['es'] } },
  })
  const code = (Array.isArray(out) ? out : [out])
    .flatMap((o) => ('output' in o ? o.output : []))
    .map((c) => (c.type === 'chunk' ? c.code : ''))
    .join('\n')
  expect(code).toContain('conduit')
  for (const marker of serverOnly) expect(code, marker).not.toContain(marker)
})
