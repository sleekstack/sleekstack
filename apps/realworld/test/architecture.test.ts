import * as fs from 'node:fs'
import * as path from 'node:path'
import { serverServices } from '@sleekstack/ui-vite'
import ts from 'typescript'
import { build } from 'vite'
import { expect, it } from 'vitest'
import { routes } from '../vite.config'

// Layout of app/: a folder with a `page.tsx` is a route, `layout.tsx` wraps the pages below
// it, `loading.tsx` is their fallback while they suspend, `error.tsx` renders in their place when they fail,
// `not-found.tsx` and `global-error.tsx` (root only) are the 404 and last-resort error pages, a `route.ts` is a
// Controller and `_defaults.ts` wraps the Controllers below it. A `@slot` folder holds a layout's slot: its `default.tsx`
// and intercepting pages (`(.)x/page.tsx`). Anything else is private: a `_` file or folder. Pages
// import modules only through their `index`, and never `app/api/`; `app/api/` is server code.
//
// server/ holds only the RPC Files (`*.rpc.ts`) and `_defaults.ts`, whose `wrap` runs around every RPC method.
//
// Layout of modules/ (modular clean architecture; dependencies point inward):
//   <name>/           one per domain (identity, articles, comments), each with its own layers:
//     domain/           pure model: entities, Record Types, ports (service Tags); no UI framework
//     application/      use cases and UI state over the domain
//     infrastructure/   adapters for the module's ports; `infrastructure/index` exports its Layers
//     presentation/     the UI
//     services/         server code: the module's server services and Layer Files
//     index             the module's public API: all another module (or a page) may import
//   shared/           what the pages share (loaders, form parts), and in `shared/services/` the server's shared services
// Modules reach each other only through `index`, and only along MODULE_DEPS (no cycles); server code may also import
// another module's `services/`. Only server code (`services/`, `app/api/`, `server/`, `server.ts`) imports `services/`.
// Everything else is client code: it never imports a Node built-in (`node:sqlite`, `node:crypto`, ...).
//
// Files at the project root:
//   errors            the tagged domain error set, shared by every module and both server surfaces
//   layers            composition root: the only importer of the modules' `infrastructure`
//   app, main         composition roots for the UI
//   server, dev       the server entry and the dev server's middleware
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
const LAYERS = ['domain', 'application', 'infrastructure', 'presentation', 'services'] as const
const SERVER_PACKAGES = [
  'sharp',
  '@sleekstack/admin',
  'effect',
  '@sleekstack/start',
  '@sleekstack/query',
  '@sleekstack/db',
  '@sleekstack/auth',
  '@sleekstack/observability',
  '@sleekstack/cache',
  '@sleekstack/events',
  '@sleekstack/jobs',
  '@sleekstack/mail',
  '@sleekstack/notifications',
  '@sleekstack/realtime',
  '@sleekstack/realtime/postgres',
  '@sleekstack/storage',
  '@sleekstack/storage/s3',
  // Mail bodies are JSX, rendered on the server.
  '@sleekstack/ui',
  '@sleekstack/ui/jsx-runtime',
  // Open Graph cards: the docs site's renderer, over font files beside the module.
  '@sleekstack/ui-vite/og',
]
const SERVICES = /^modules\/[^/]+\/services\//
/** Server code: a module's `services/`, the Controllers, the RPC Files, the server entry and the middleware. */
const isServer = (mod: string) =>
  SERVICES.test(mod) ||
  /^(app\/api|server)\//.test(mod) ||
  /^app\/(.+\/)?route$/.test(mod) ||
  mod === 'server' ||
  mod === 'middleware'

const ruleOf = (mod: string): Rule | undefined => {
  if (mod === 'modules/shared/services/language') return { local: [], packages: ['@sleekstack/i18n/server', ROUTES] }
  if (mod === 'modules/shared/models') return { local: ['errors'], packages: ['@sleekstack/model', 'effect'] }
  if (mod === 'modules/shared/services/migrations/0008_model_fields')
    return { local: [], packages: ['@sleekstack/db', '@sleekstack/model'] }
  if (/^modules\/[^/]+\/services\/[^/]+-repository$/.test(mod))
    return {
      local: ['index', 'domain/', 'modules/shared/models'],
      packages: ['kysely', 'effect', '@sleekstack/db', '@sleekstack/model/server'],
    }
  if (mod.startsWith('modules/shared/services/'))
    return { local: ['modules/shared/services/', 'modules/shared/site', 'errors'], packages: SERVER_PACKAGES }
  const m = /^modules\/(?!shared\/)([^/]+)\/(.+)$/.exec(mod)
  if (m) {
    const [, , rest] = m as unknown as [string, string, string]
    if (rest === 'index') return { local: ['domain/', 'application/', 'presentation/'], packages: [] }
    const layer = rest.split('/')[0]
    // Record Types are domain: `@sleekstack/record`, the generated client's error types for an adapter's failures, and
    // the Models their Serializers read.
    if (layer === 'domain')
      return {
        local: ['domain/', 'errors', 'modules/shared/models'],
        packages: ['effect', '@sleekstack/record', '@sleekstack/start/client'],
      }
    if (mod === 'modules/identity/application/avatar-mode')
      return { local: [], packages: ['effect', '@sleekstack/router', RPC] }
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
    if (layer === 'services')
      return {
        local: ['index', 'domain/', 'services/', 'errors', 'modules/shared/services/'],
        packages: SERVER_PACKAGES,
      }
    if (layer === 'presentation')
      return {
        local: ['domain/', 'application/', 'presentation/', 'errors'],
        packages: ['effect', '@sleekstack/core', '@sleekstack/i18n', '@sleekstack/router', UI, RPC],
      }
    return undefined
  }
  if (mod.startsWith('modules/shared/'))
    return {
      local: ['modules/shared/', 'errors'],
      packages: [
        'effect',
        '@sleekstack/start/client',
        '@sleekstack/core',
        '@sleekstack/record',
        '@sleekstack/realtime',
        '@sleekstack/router',
        UI,
        RPC,
      ],
    }
  if (mod.startsWith('app/api/'))
    return {
      local: ['app/api/', 'modules/shared/services/', 'errors'],
      packages: [
        'effect',
        '@sleekstack/start',
        '@sleekstack/auth',
        '@sleekstack/cache',
        '@sleekstack/events',
        '@sleekstack/storage',
      ],
    }
  if (mod === 'app/language/route')
    return { local: ['modules/shared/services/language'], packages: ['@sleekstack/start'] }
  // A Controller outside /api/ (the health check) is server code too.
  if (/^app\/(.+\/)?route$/.test(mod)) return { local: ['modules/shared/services/'], packages: SERVER_PACKAGES }
  if (mod.startsWith('app/'))
    return {
      local: ['app/', 'modules/shared/', 'errors'],
      packages: [
        'effect',
        '@sleekstack/core',
        '@sleekstack/i18n',
        '@sleekstack/record',
        '@sleekstack/pacer',
        '@sleekstack/virtual',
        '@sleekstack/table',
        '@sleekstack/ranger',
        // Table features, column helpers and row models: `@sleekstack/table` binds the table, not these.
        '@tanstack/table-core',
        '@sleekstack/router',
        // `formPost`: a form's no-JavaScript fallback.
        '@sleekstack/start/client',
        UI,
        '@sleekstack/ui/jsx-runtime',
        ROUTES,
        RPC,
      ],
    }
  const exact: Record<string, Rule> = {
    errors: { local: [], packages: ['effect', '@sleekstack/record'] },
    layers: { local: [], packages: ['effect', '@sleekstack/query/ui'] },
    app: { local: [], packages: [UI, '@sleekstack/router', ROUTES] },
    main: {
      local: ['app', 'layers', 'modules/shared/site'],
      packages: [
        'effect',
        '@sleekstack/core',
        '@sleekstack/router',
        '@sleekstack/start/client',
        'virtual:sleek/server',
      ],
    },
    server: {
      local: ['app', 'modules/shared/services/config'],
      packages: ['@sleekstack/cache', '@sleekstack/start', '@sleekstack/ui', 'virtual:sleek/server-registry'],
    },
    dev: { local: [], packages: ['node:http', '@sleekstack/start', '@sleekstack/start/node'] },
    middleware: {
      local: ['modules/shared/services/language'],
      packages: ['effect', '@sleekstack/start', '@sleekstack/router', ROUTES],
    },
  }
  return exact[mod]
}
const allows = (list: ReadonlyArray<string>, target: string) =>
  list.some((l) => (l.endsWith('/') ? target.startsWith(l) : target === l))

const root = path.join(__dirname, '..')
const appDir = path.join(root, 'app')
const modulesDir = path.join(root, 'modules')
const serverDir = path.join(root, 'server')
const isSource = (name: string) => /\.tsx?$/.test(name) && !name.endsWith('.d.ts')
/** The source files at the project root: the entries and composition roots (`vite.config.ts` is tooling). */
const rootFiles = fs
  .readdirSync(root)
  .filter((n) => isSource(n) && n !== 'vite.config.ts')
  .map((n) => path.join(root, n))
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
/** A file's module name: its path from the project root (`errors`, `app/...`, `modules/...`). */
const nameOf = (abs: string) => path.relative(root, abs).split(path.sep).join('/')
const moduleOf = (file: string) => nameOf(file).replace(/\.tsx?$/, '')
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"\n]+)['"]/g
const importsOf = (file: string): string[] => [...fs.readFileSync(file, 'utf8').matchAll(IMPORT)].map((m) => m[1]!)

/** An import's target as a module name (`nameOf`): a file first (`./app` is `app.tsx`), else a directory's `index`. */
const resolve = (file: string, spec: string) => {
  const abs = path.resolve(path.dirname(file), spec)
  const isFile = ['.ts', '.tsx'].some((ext) => fs.existsSync(abs + ext))
  return !isFile && fs.existsSync(abs) && fs.statSync(abs).isDirectory() ? `${nameOf(abs)}/index` : nameOf(abs)
}

/** What `file` (at the root, or under modules/ or app/) breaks by importing `specs`. */
const violationsOf = (file: string, specs: ReadonlyArray<string>): string[] => {
  const mod = moduleOf(file)
  const rule = ruleOf(mod)
  if (!rule) return [`${mod} has no rule`]
  const self = /^modules\/(?!shared\/)([^/]+)\//.exec(mod)?.[1]
  const violations: string[] = []
  for (const spec of specs) {
    if (!spec.startsWith('.')) {
      if (!rule.packages.includes(spec)) violations.push(`${mod} must not import "${spec}"`)
      continue
    }
    const target = resolve(file, spec)
    if (/^app\/(.+\/)?route$/.test(target) && !isServer(mod)) {
      violations.push(`${mod} must not import ./${target}: Controllers are server code`)
      continue
    }
    if (SERVICES.test(target) && !isServer(mod)) {
      violations.push(`${mod} must not import ./${target}: services/ is server code`)
      continue
    }
    const other = /^modules\/(?!shared\/)([^/]+)\/(.*)$/.exec(target)
    if (other && other[1] !== self) {
      // Another module: its `index`, along MODULE_DEPS. Its `infrastructure` only from the `layers` root.
      const [, name, rest] = other as unknown as [string, string, string]
      if (mod === 'layers' && (rest === 'infrastructure/index' || rest === 'index')) continue
      if (rest !== 'index' && !rest.startsWith('services/'))
        violations.push(`${mod} must reach modules/${name} only through its index (imports ./${target})`)
      else if (!self && !/^(modules\/shared|app|server)\//.test(mod) && !['app', 'server', 'middleware'].includes(mod))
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
const SPECIAL =
  /^(?:(?:[^/]+\/)*(?:page\.tsx|layout\.tsx|loading\.tsx|error\.tsx|route\.ts|_defaults\.ts)|(?:[^/]+\/)*@[^/]+\/default\.tsx|not-found\.tsx|global-error\.tsx|routes\.gen\.d\.ts)$/

it('app/ follows the app directory layout, and routes live nowhere else', () => {
  const all = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? all(path.join(dir, e.name)) : [path.join(dir, e.name)]))
  const rel = (f: string) => path.relative(appDir, f).split(path.sep).join('/')
  // Private (`_`) files and folders hold what the pages share; `_defaults.ts` is the one reserved `_` name.
  const misplaced = all(appDir)
    .map(rel)
    .filter((f) => !SPECIAL.test(f) && !f.split('/').some((s) => s.startsWith('_')))
  expect(
    misplaced,
    'files under app/ that are neither a page, layout, loading, error, not-found, route nor private',
  ).toEqual([])
  expect(
    all(serverDir).filter((f) => !f.endsWith('.rpc.ts') && f !== path.join(serverDir, '_defaults.ts')),
    'server/ holds only RPC Files and its _defaults.ts',
  ).toEqual([])
  const routeLike = [...rootFiles, ...all(modulesDir), ...all(serverDir).filter((f) => f.endsWith('.rpc.ts'))]
    .map((f) => path.relative(root, f).split(path.sep).join('/'))
    .filter((f) =>
      /(^|\/)(page|layout|loading|error|global-error|not-found|route)\.tsx?$|\.controller\.ts$|_defaults\.ts$/.test(f),
    )
  expect(routeLike, 'pages and Controllers belong in app/').toEqual([])
})

it('every root file and every file under modules/ and app/ has a rule, and every module has only the known layers', () => {
  const mods = [...rootFiles, ...files(modulesDir), ...files(appDir)].map(moduleOf)
  expect(mods.filter((m) => !ruleOf(m))).toEqual([])
  for (const name of Object.keys(MODULE_DEPS)) {
    const own = mods.filter((m) => m.startsWith(`modules/${name}/`))
    expect(own, name).toContain(`modules/${name}/index`)
    expect(
      own.filter((m) => m !== `modules/${name}/index` && !LAYERS.includes(m.split('/')[2] as (typeof LAYERS)[number])),
    ).toEqual([])
  }
  expect(
    fs.readdirSync(modulesDir).filter((n) => n !== 'shared' && !(n in MODULE_DEPS)),
    'every module has a MODULE_DEPS entry',
  ).toEqual([])
})

it('files import only what their layer allows, and modules reach each other only through index', () => {
  expect(
    [...rootFiles, ...files(modulesDir), ...files(appDir)].flatMap((file) => violationsOf(file, importsOf(file))),
  ).toEqual([])
})

// The browser's adapter Layers are infrastructure (over RPC); the server's are services Layer Files (over the database).
it('Record Types and their adapter Tags are domain, adapter Layers infrastructure or services, and only layers composes them', () => {
  const sources = [...rootFiles, ...files(modulesDir)].map((f) => ({
    mod: moduleOf(f),
    code: fs.readFileSync(f, 'utf8'),
  }))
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
    adapterTags: placesOf(/\bclass \w+Adapter extends Context\.Service\b/),
    adapterLayers: placesOf(/\bLayer\.\w+\(\s*\w+Adapter\b/),
    composedBy: placesOf(/\b\w+AdapterLive\b/),
  }).toEqual({
    records: ['domain'],
    adapterTags: ['domain'],
    adapterLayers: ['infrastructure', 'services'],
    composedBy: ['infrastructure', 'layers'],
  })
})

it('only the site reader and client decoder reach main', () => {
  const entry = path.join(root, 'main.tsx')
  expect(violationsOf(entry, ['./modules/shared/site', '@sleekstack/start/client'])).toEqual([])
  expect(violationsOf(entry, ['./modules/shared/services/config', '@sleekstack/start'])).toHaveLength(2)
  expect(violationsOf(path.join(modulesDir, 'shared/site.ts'), ['./services/config'])).toHaveLength(1)
})

it('keeps Controllers out of Pages and Page catalogs out of shared modules', () => {
  expect(violationsOf(path.join(appDir, 'layout.tsx'), ['./language/route'])).toHaveLength(1)
  expect(violationsOf(path.join(modulesDir, 'shared/form.tsx'), ['../../app/_messages'])).toHaveLength(1)
})

it('client code that imports services/ or a Node built-in is a violation', () => {
  const page = path.join(modulesDir, 'identity', 'presentation', 'login.tsx')
  expect(violationsOf(page, ['../../shared/services/db', '../services/session', 'node:sqlite', 'node:crypto'])).toEqual(
    [
      'modules/identity/presentation/login must not import ./modules/shared/services/db: services/ is server code',
      'modules/identity/presentation/login must not import ./modules/identity/services/session: services/ is server code',
      'modules/identity/presentation/login must not import "node:sqlite"',
      'modules/identity/presentation/login must not import "node:crypto"',
    ],
  )
})

it('keeps cover decoding and publication out of the article Page', () => {
  const page = path.join(appDir, 'article/[slug]/page.tsx')
  for (const spec of ['sharp', '@sleekstack/storage', '../../../modules/articles/services/articles'])
    expect(violationsOf(page, [spec])).toHaveLength(1)
})

it('keeps the editor out of draft storage and server policy', () => {
  const editor = path.join(appDir, '(guarded)/editor/_editor.tsx')
  expect(
    violationsOf(editor, [
      '@sleekstack/storage',
      '../../../modules/articles/services/drafts',
      '../../../modules/articles/services/policy',
    ]),
  ).toHaveLength(3)
})

it('keeps avatar transport, decoder, settings and identity services out of the browser', () => {
  for (const file of ['presentation/avatar.tsx', 'application/avatar-mode.ts']) {
    const entry = path.join(modulesDir, 'identity', file)
    for (const spec of [
      'node:dns/promises',
      'node:https',
      '@sleekstack/storage',
      '@sleekstack/storage/remote-decode',
      '../../shared/services/config',
      '../services/avatars.layer',
    ])
      expect(violationsOf(entry, [spec])).toHaveLength(1)
    expect(violationsOf(entry, ['@sleekstack/router', RPC])).toEqual([])
  }
})

it('allows the Postgres broker in the Layer but not the browser', () => {
  const broker = ['@sleekstack/realtime/postgres']
  expect(violationsOf(path.join(modulesDir, 'shared/services/realtime.layer.ts'), broker)).toEqual([])
  for (const file of ['modules/shared/live.ts', 'app/layout.tsx']) {
    expect(violationsOf(path.join(root, file), broker)).toHaveLength(1)
  }
})

const pkg = (p: string) => path.join(__dirname, '../../../packages', p)
// The workspace packages as TypeScript source, so the build never reads a dist that another task is rebuilding.
const sourceAlias = [
  { find: /^@sleekstack\/(ui|core|model|record|query|router)$/, replacement: pkg('$1/src/index.ts') },
  { find: /^@sleekstack\/(ui|model|query|start)\/(.*)$/, replacement: pkg('$1/src/$2.ts') },
]

it('keeps SQL statements in Repositories, Migrations and the database probe', () => {
  const allowed = /(?:\/services\/(?:[^/]+-repository|migrations\/[^/]+)|^app\/healthz\/route)$/
  const hasStatement = (file: string) => {
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    const visit = (node: ts.Node): boolean | undefined => {
      if (ts.isTaggedTemplateExpression(node)) {
        const text = ts.isTemplateExpression(node.template) ? node.template.head.text : node.template.text
        if (/^\s*(select|insert|update|delete|with|alter|create|drop|pragma)\b/i.test(text)) return true
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        if (['unsafe', 'onDialectOrElse'].includes(node.expression.name.text)) return true
      }
      return ts.forEachChild(node, visit)
    }
    return visit(source)
  }
  const offenders = [...rootFiles, ...files(appDir), ...files(modulesDir), ...files(serverDir)]
    .filter((file) => {
      const name = moduleOf(file)
      return isServer(name) && !allowed.test(name) && hasStatement(file)
    })
    .map(moduleOf)
  expect(offenders).toEqual([])
})

it('the client chunk holds no server module', { timeout: 60_000 }, async () => {
  // Strings only the server side holds: the database file (shared/services/config.ts), the schema (its first migration)
  // and the session cookie's name (identity/services/session.ts).
  const serverOnly = ['./data/conduit.db', 'CREATE TABLE', 'conduit_session']
  const serverSource = [
    'shared/services/config.ts',
    'shared/services/migrations/0001_init.ts',
    'identity/services/session.ts',
  ]
    .map((f) => fs.readFileSync(path.join(modulesDir, f), 'utf8'))
    .join()
  for (const marker of serverOnly) expect(serverSource).toContain(marker)
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [
      routes(),
      serverServices(),
      {
        name: 'check-client-imports',
        enforce: 'pre',
        resolveId(id, importer) {
          if (
            /^(?:node:|(?:@sleekstack\/db|@sleekstack\/model\/(?:server|migrations)|kysely|busboy|sharp|fontkit|playwright(?:-core)?)(?:\/|$))/.test(
              id,
            )
          )
            this.error(`${importer} imports ${id} in the browser`)
        },
      },
    ],
    resolve: { alias: sourceAlias },
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, minify: true, lib: { entry: path.join(root, 'main.tsx'), formats: ['es'] } },
  })
  const code = (Array.isArray(out) ? out : [out])
    .flatMap((o) => ('output' in o ? o.output : []))
    .map((c) => (c.type === 'chunk' ? c.code : ''))
    .join('\n')
  expect(code).toContain('conduit')
  for (const marker of serverOnly) expect(code, marker).not.toContain(marker)
})
