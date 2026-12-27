import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import { createServer as listen } from 'node:http'
import type { AddressInfo } from 'node:net'
import * as os from 'node:os'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { TaggedErrorSchema, TypeSchema } from '@sleekstack/analyze'
import { Result, Schema, SchemaTransformation } from 'effect'
import ts from 'typescript'
import { build, createServer, resolveConfig, type InlineConfig, type Plugin, type ViteDevServer } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { devMiddleware } from '../dev.js'
import { sleekstack } from '../index.js'
import { routes } from '../routes.js'
import { discoverControllers, printSchema, serverServices, type ServerServicesOptions } from '../server-services.js'

/** A server-only file (a Layer File) for the boundary tests. */
const PROFILES = `import { Layer } from 'effect'\n\nexport const ProfilesLive = Layer.empty\nexport default ProfilesLive\n`
const START_CLIENT = path.resolve(import.meta.dirname, '../../../start/src/client.ts')
/** `@sleekstack/record` is no dependency of ui-vite; a served record's fixture reaches its source. */
const RECORD = path.resolve(import.meta.dirname, '../../../record/src/index.ts')
const CLIENT = 'virtual:sleek/server'
const REGISTRY = 'virtual:sleek/server-registry'
const SERVER_APP = 'virtual:sleek/server-app'
const RPC = 'virtual:sleek/rpc'
/** A server entry calling `start()` with no options, and a test of it for a nested vitest run. */
const APP_FIXTURE = path.join(import.meta.dirname, 'fixtures/server-app')
const serverApp = Object.fromEntries(
  fs.readdirSync(APP_FIXTURE).map((file) => [file, fs.readFileSync(path.join(APP_FIXTURE, file), 'utf8')]),
)
/** A fixture of app files (not its committed declaration) as `scaffold` extras: its directories beside `src`. */
const appFiles = (fixture: string) => {
  const dir = path.join(import.meta.dirname, 'fixtures', fixture)
  return Object.fromEntries(
    fs
      .readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => fs.statSync(path.join(dir, f)).isFile() && !f.endsWith('.gen.d.ts'))
      .map((f) => [`../${f}`, fs.readFileSync(path.join(dir, f), 'utf8')]),
  )
}
const controllerFiles = appFiles('controllers')
/** One Controller with a referenced Schema, string codecs and an option chain (`_defaults.ts` maps decode failures to 422). */
const CONTROLLER_APP = path.join(import.meta.dirname, 'fixtures/controller-app')
const controllerApp = appFiles('controller-app')
/** A class Controller declaring a viewer its directory `wrap` provides, and a Service file. */
const CLASS_CONTROLLER_APP = path.join(import.meta.dirname, 'fixtures/class-controller-app')
const classControllerApp = appFiles('class-controller-app')
/** One RPC File (`delete`, a typed error class, a referenced Schema). */
const RPC_APP = path.join(import.meta.dirname, 'fixtures/rpc-files')
const rpcApp = appFiles('rpc-files')
/** Three Layer Files (one outside the server directory) composed by requirement, one under `test/`, and a server entry whose explicit `layer` shadows `Config`. */
const LAYER_APP = path.join(import.meta.dirname, 'fixtures/layer-files')
const layerApp = appFiles('layer-files')

describe('the printed Schemas over the wire', () => {
  const str = { kind: 'string' } as const
  const num = { kind: 'number' } as const
  const none = { kind: 'undefined' } as const
  const alias = (_file: string, name: string) => name
  class Invalid extends Schema.TaggedError<Invalid>()('Invalid', {
    errors: Schema.Record(Schema.String, Schema.Array(Schema.String)),
  }) {}
  const schemaOf = (description: TypeSchema | TaggedErrorSchema) =>
    new Function('Schema', 'SchemaTransformation', 'Invalid', `return ${printSchema(description, alias)}`)(
      Schema,
      SchemaTransformation,
      Invalid,
    ) as Schema.Codec<any, any>
  // Each value goes through the Schema's encode, JSON text and decode, as a call does.
  const roundTrip = (description: TypeSchema | TaggedErrorSchema, value: unknown) => {
    const schema = schemaOf(description)
    const text = JSON.stringify(Schema.encodeSync(schema)(value))
    return Schema.decodeUnknownSync(schema)(text === undefined ? undefined : JSON.parse(text))
  }

  it.each<[string, TypeSchema, unknown]>([
    ['string', str, 'a'],
    ['number', num, 1.5],
    ['boolean', { kind: 'boolean' }, false],
    ['null', { kind: 'null' }, null],
    ['literal', { kind: 'literal', value: 'a' }, 'a'],
    ['union', { kind: 'union', members: [str, num, { kind: 'null' }] }, null],
    ['readonly array', { kind: 'array', readonly: true, element: num }, [1, 2]],
    ['mutable array', { kind: 'array', readonly: false, element: str }, ['a']],
    [
      'object with an optional property left out',
      { kind: 'object', properties: [{ name: 'a', optional: true, type: str }] },
      {},
    ],
    [
      'object with a property that may be undefined and is',
      { kind: 'object', properties: [{ name: 'a', optional: false, type: { kind: 'union', members: [str, none] } }] },
      { a: undefined },
    ],
    [
      'nested objects in arrays',
      {
        kind: 'array',
        readonly: true,
        element: { kind: 'object', properties: [{ name: 'n', optional: false, type: num }] },
      },
      [{ n: 1 }],
    ],
    [
      'string-keyed record',
      { kind: 'record', readonly: true, value: { kind: 'array', readonly: true, element: str } },
      { a: ['x'], b: [] },
    ],
  ])('%s', (_, description, value) => expect(roundTrip(description, value)).toEqual(value))

  it.each<[string, TypeSchema, ReadonlyArray<readonly [string, unknown]>, readonly string[]]>([
    [
      'number',
      { kind: 'number', codec: 'string' },
      [
        ['0', 0],
        ['-2', -2],
        ['1.5', 1.5],
      ],
      ['', ' 1', '1e3', '0x10', 'NaN', 'Infinity', '.5', '1.', '+1', '1'.repeat(400)],
    ],
    [
      'boolean',
      { kind: 'boolean', codec: 'string' },
      [
        ['true', true],
        ['false', false],
      ],
      ['', 'TRUE', '1', 'yes'],
    ],
  ])(
    'the %s string codec reads a path or query value from its text, and nothing else',
    (_, description, read, refused) => {
      const decode = Schema.decodeUnknownResult(schemaOf(description))
      expect(read.map(([text]) => Result.getOrThrow(decode(text)))).toEqual(read.map(([, value]) => value))
      expect(refused.filter((text) => Result.isSuccess(decode(text)))).toEqual([])
    },
  )

  it('decodes a Schema.TaggedError back into its class', () => {
    const decoded = roundTrip(
      { kind: 'taggedError', name: 'Invalid', file: 'errors.ts', fields: [], schema: true },
      new Invalid({ errors: { email: ['is taken'] } }),
    )
    expect(decoded).toBeInstanceOf(Invalid)
    expect(decoded).toMatchObject({ _tag: 'Invalid', errors: { email: ['is taken'] } })
  })
})

describe('printSchema', () => {
  const str = { kind: 'string' } as const
  const alias = (file: string, name: string) => `${name}@${file}`
  it.each<[TypeSchema | TaggedErrorSchema, string]>([
    [str, 'Schema.String'],
    [{ kind: 'number' }, 'Schema.Number'],
    [{ kind: 'boolean' }, 'Schema.Boolean'],
    [{ kind: 'null' }, 'Schema.Null'],
    [{ kind: 'undefined' }, 'Schema.Undefined'],
    [{ kind: 'void' }, 'Schema.Void'],
    [{ kind: 'literal', value: 'a' }, 'Schema.Literal("a")'],
    [{ kind: 'literal', value: 1 }, 'Schema.Literal(1)'],
    [{ kind: 'literal', value: true }, 'Schema.Literal(true)'],
    [{ kind: 'union', members: [str, { kind: 'null' }] }, 'Schema.Union([Schema.String, Schema.Null])'],
    [{ kind: 'array', readonly: true, element: str }, 'Schema.Array(Schema.String)'],
    [{ kind: 'array', readonly: false, element: str }, 'Schema.mutable(Schema.Array(Schema.String))'],
    [{ kind: 'object', properties: [] }, 'Schema.Struct({})'],
    [
      {
        kind: 'object',
        properties: [
          { name: 'name', optional: false, type: str },
          { name: 'a-b', optional: true, type: { kind: 'object', properties: [] } },
        ],
      },
      'Schema.Struct({ "name": Schema.String, "a-b": Schema.optional(Schema.Struct({})) })',
    ],
    [
      {
        kind: 'object',
        properties: [
          { name: 'a', optional: false, type: { kind: 'undefined' } },
          { name: 'b', optional: false, type: { kind: 'union', members: [str, { kind: 'undefined' }] } },
        ],
      },
      'Schema.Struct({ "a": Schema.optional(Schema.Undefined), "b": Schema.optional(Schema.Union([Schema.String, Schema.Undefined])) })',
    ],
    [
      { kind: 'taggedError', name: 'Missing', file: 'src/errors.ts', fields: [] },
      'taggedError(Missing@src/errors.ts, {})',
    ],
    [
      { kind: 'taggedError', name: 'NameTaken', file: 'a.ts', fields: [{ name: 'name', optional: false, type: str }] },
      'taggedError(NameTaken@a.ts, { "name": Schema.String })',
    ],
    [{ kind: 'taggedError', name: 'Invalid', file: 'e.ts', fields: [], schema: true }, 'Invalid@e.ts'],
    [{ kind: 'ref', file: 'schemas.ts', name: 'User' }, 'User@schemas.ts'],
    [
      { kind: 'number', codec: 'string' },
      'Schema.String.check(Schema.isPattern(/^-?\\d+(\\.\\d+)?$/)).pipe(Schema.decodeTo(Schema.Finite, SchemaTransformation.numberFromString))',
    ],
    [
      { kind: 'boolean', codec: 'string' },
      "Schema.Literals(['true', 'false']).pipe(Schema.decodeTo(Schema.Boolean, SchemaTransformation.transform({ decode: (s) => s === 'true', encode: String })))",
    ],
    [{ kind: 'record', readonly: true, value: str }, 'Schema.Record(Schema.String, Schema.String)'],
    [{ kind: 'record', readonly: false, value: str }, 'Schema.mutable(Schema.Record(Schema.String, Schema.String))'],
  ])('%j prints %s', (description, expected) => expect(printSchema(description, alias)).toBe(expected))
})

let server: ViteDevServer | undefined
let base = ''
afterEach(async () => {
  await server?.close()
  server = undefined
  fs.rmSync(base, { recursive: true, force: true })
})

/** A copy of the fixture in `src`, plus `extra` files (relative to `src`), with a tsconfig the analyzer reads. */
const scaffold = (extra: Record<string, string> = {}) => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ui-vite-server-services-')))
  fs.symlinkSync(path.resolve(import.meta.dirname, '../../node_modules'), path.join(base, 'node_modules'))
  const root = path.join(base, 'app')
  const src = path.join(root, 'src')
  fs.mkdirSync(src, { recursive: true })
  for (const [file, text] of Object.entries(extra)) {
    fs.mkdirSync(path.dirname(path.join(src, file)), { recursive: true })
    fs.writeFileSync(path.join(src, file), text)
  }
  fs.writeFileSync(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        skipLibCheck: true,
        noEmit: true,
        paths: { '@sleekstack/start/client': [START_CLIENT], '@sleekstack/record': [RECORD] },
      },
      // The analyzer reads the Controllers under `app` and `lib` (the `appDir` tests).
      include: ['*.ts', 'src', 'server', 'app', 'lib', 'modules'],
    }),
  )
  return { root, src }
}
/** The type errors of the scaffold's TypeScript program. */
const typeErrors = (root: string) => {
  const { config } = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root)
  const program = ts.createProgram(parsed.fileNames, parsed.options)
  return ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
}
/** `@sleekstack/start/client` is its source, so the generated code runs. */
const config = (root: string, options?: ServerServicesOptions): InlineConfig => ({
  root,
  configFile: false,
  logLevel: 'silent',
  plugins: [serverServices(options)],
  resolve: { alias: { '@sleekstack/start/client': START_CLIENT, '@sleekstack/record': RECORD } },
})

/** A dev server (no file watching: tests emit watcher events) over `scaffold(extra)`. */
const serve = async (extra: Record<string, string> = {}, plugins: Plugin[] = [serverServices()]) => {
  const { root, src } = scaffold(extra)
  server = await createServer({
    ...config(root),
    plugins,
    // The client environment's dependency optimizer would hold `close` for its run.
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null },
  })
  await server.pluginContainer.buildStart({})
  const load = async (id: string) => {
    // A string, or since Vite 8.4 the load result `{ code }`.
    const loaded = (await server!.pluginContainer.load(`\0${id}`)) as string | { code: string }
    return (typeof loaded === 'string' ? loaded : loaded.code).replaceAll(root, '<root>')
  }
  return { server, root, src, load, declaration: path.join(root, 'server.gen.d.ts') }
}

describe('serverServices()', () => {
  it('is in the sleekstack() plugins and exported on its own', () => {
    expect(sleekstack().map((p) => p.name)).toContain('sleekstack:server-services')
    expect(serverServices().name).toBe('sleekstack:server-services')
  })

  it('looks for dependencies from index.html alone, unless the config names its own entries', async () => {
    const entries = async (config: object) =>
      (await resolveConfig({ configFile: false, plugins: [serverServices()], ...config }, 'serve')).optimizeDeps.entries
    expect(await entries({})).toBe('index.html')
    expect(await entries({ optimizeDeps: { entries: ['a.html'] } })).toEqual(['a.html'])
    expect(await entries({ build: { rollupOptions: { input: 'b.html' } } })).toBeUndefined()
  })

  it("fills process.env from the mode's .env files, never over a variable already set", async () => {
    process.env.SLEEK_ENV_SET = 'from the environment'
    try {
      await serve({
        '../.env': 'SLEEK_ENV_FILE=from .env\nSLEEK_ENV_SET=from .env\nSLEEK_ENV_MODE=from .env\n',
        '../.env.development': 'SLEEK_ENV_MODE=from .env.development\n',
      })
      expect([process.env.SLEEK_ENV_FILE, process.env.SLEEK_ENV_SET, process.env.SLEEK_ENV_MODE]).toEqual([
        'from .env',
        'from the environment',
        'from .env.development',
      ])
    } finally {
      for (const name of ['SLEEK_ENV_FILE', 'SLEEK_ENV_SET', 'SLEEK_ENV_MODE']) delete process.env[name]
    }
  })
})

describe('server boundary', () => {
  /** A browser entry reaching `page.ts`, which imports from the implementation as `page`. */
  const app = (page: string, extra: Record<string, string> = {}) => {
    const { root } = scaffold({
      'main.ts': `import layer from '${CLIENT}'\nimport { page } from './page'\nconsole.log(layer, page)\n`,
      'page.ts': page,
      'profiles.layer.ts': PROFILES,
      ...extra,
    })
    fs.writeFileSync(path.join(root, 'index.html'), '<script type="module" src="/src/main.ts"></script>')
    return root
  }
  const client = (root: string) => build({ ...config(root), build: { write: false } })
  const ssr = (root: string) => build({ ...config(root), build: { write: false, ssr: 'src/main.ts' } })

  it('fails the client build naming the import chain; the SSR build of the same app succeeds', async () => {
    const root = app(`import { ProfilesLive } from './profiles.layer'\nexport const page = ProfilesLive\n`)
    await expect(client(root)).rejects.toThrow(
      'the server-only "src/profiles.layer.ts" is in the browser build: index.html -> src/main.ts -> src/page.ts -> src/profiles.layer.ts',
    )
    await expect(ssr(root)).resolves.toBeDefined()
  })

  it('gives the browser only PUBLIC_ variables, and fails its build on a server one, naming file and line', async () => {
    const root = app(`export const page = import.meta.env.PUBLIC_SITE\n`)
    fs.writeFileSync(path.join(root, '.env'), 'PUBLIC_SITE=https://site.test\nSECRET_KEY=s3cret\n')
    const out = JSON.stringify(await client(root))
    expect([out.includes('https://site.test'), out.includes('s3cret')]).toEqual([true, false])
    for (const read of [
      'import.meta.env.SECRET_KEY',
      'process.env.SECRET_KEY',
      'import.meta.env.SLEEK_RUNTIME_PUBLIC',
      'process.env.PUBLIC_CONDUIT_URL',
    ]) {
      fs.writeFileSync(path.join(root, 'src/page.ts'), `// the key\nexport const page = ${read}\n`)
      await expect(client(root)).rejects.toThrow(`src/page.ts:2 reads ${read} in the browser build`)
    }
    await expect(ssr(root)).resolves.toBeDefined()
  })

  it('lets a type-only import of a server file through', async () => {
    const root = app(
      `import type { ProfilesLive } from './profiles.layer'\nexport const page: typeof ProfilesLive | 1 = 1\n`,
    )
    await expect(client(root)).resolves.toBeDefined()
  })

  it('fails the dev client load naming the import chain', async () => {
    const { server } = await serve({
      'main.ts': `import { page } from './page'\nconsole.log(page)\n`,
      'page.ts': `import { ProfilesLive } from './profiles.layer'\nexport const page = ProfilesLive\n`,
      'profiles.layer.ts': PROFILES,
    })
    const env = server.environments.client
    await env.transformRequest('/src/main.ts')
    await env.transformRequest('/src/page.ts')
    await expect(env.transformRequest('/src/profiles.layer.ts')).rejects.toThrow(
      'src/main.ts -> src/page.ts -> src/profiles.layer.ts',
    )
    await expect(server.environments.ssr.transformRequest('/src/profiles.layer.ts')).resolves.toBeTruthy()
  })

  it('lets a test import a server file in the client environment (vitest runs jsdom tests there)', async () => {
    const { server } = await serve({
      'page.test.ts': `import { ProfilesLive } from './profiles.layer'\nconsole.log(ProfilesLive)\n`,
      'profiles.layer.ts': PROFILES,
    })
    const env = server.environments.client
    await env.transformRequest('/src/page.test.ts')
    await expect(env.transformRequest('/src/profiles.layer.ts')).resolves.toBeTruthy()
  })

  it('fails the client build on a Controller reachable from a browser entry', async () => {
    const root = app(`import { users } from '../app/users/route'\nexport const page = users\n`, {
      '../app/users/route.ts': 'export const users = 1\n',
    })
    await expect(client(root)).rejects.toThrow(
      'the server-only "app/users/route.ts" is in the browser build: index.html -> src/main.ts -> src/page.ts -> app/users/route.ts',
    )
  })

  it.each([
    [undefined, 'app', 'lib'],
    ['lib', 'lib', 'app'],
  ] as const)(
    'with appDir %s, fails the dev client load of %s/_defaults.ts and not of %s/_defaults.ts',
    async (appDir, inside, outside) => {
      const { server } = await serve(
        {
          [`../${inside}/api/_defaults.ts`]: 'export const a = 1\n',
          [`../${outside}/_defaults.ts`]: 'export const b = 1\n',
        },
        [serverServices({ appDir })],
      )
      const env = server.environments.client
      await expect(env.transformRequest(`/${inside}/api/_defaults.ts`)).rejects.toThrow(
        `the server-only "${inside}/api/_defaults.ts" is in the browser build`,
      )
      await expect(env.transformRequest(`/${outside}/_defaults.ts`)).resolves.toBeTruthy()
    },
  )

  describe('sleekstack({ appDir: "lib" }), its analyzer included', () => {
    const reaching = (dir: string) => {
      const root = app(`import { a } from '../${dir}/_defaults'\nexport const page = a\n`, {
        [`../${dir}/_defaults.ts`]: 'export const a = 1\n',
      })
      return build({ ...config(root), plugins: sleekstack({ appDir: 'lib' }), build: { write: false } })
    }

    it('builds a client reaching app/_defaults.ts', () => expect(reaching('app')).resolves.toBeDefined())

    it('fails a client build reaching lib/_defaults.ts with ServerFileInClientGraph', () =>
      expect(reaching('lib')).rejects.toThrow('the server-only "lib/_defaults.ts" is in the browser build'))
  })

  it('lets a test-only file under test/ import a server file in the client environment', async () => {
    const { server } = await serve({
      '../test/helpers.ts': `import { ProfilesLive } from '../src/profiles.layer'\nconsole.log(ProfilesLive)\n`,
      'profiles.layer.ts': PROFILES,
    })
    const env = server.environments.client
    await env.transformRequest('/test/helpers.ts')
    await expect(env.transformRequest('/src/profiles.layer.ts')).resolves.toBeTruthy()
  })
})

// `@sleekstack/start` is the workspace link here (its built dist), as in an app of this repo.
describe('the discovered app', () => {
  const status = async (app: { fetch: (request: Request) => Promise<Response> }) =>
    (await app.fetch(new Request('http://x.test/'))).status

  it('reaches start() through ssrLoadModule: no router and no Controllers, so a page is 404', async () => {
    const { server, src } = await serve(serverApp)
    expect(await status((await server.ssrLoadModule(path.join(src, 'server.ts'))).app)).toBe(404)
  })

  it('reaches start() in a vitest run', () => {
    const { root } = scaffold(serverApp)
    const plugin = JSON.stringify(path.resolve(import.meta.dirname, '../server-services.ts'))
    fs.writeFileSync(
      path.join(root, 'vitest.config.ts'),
      `import { serverServices } from ${plugin}\nexport default { plugins: [serverServices()], test: { include: ['src/*.vitest.ts'] } }\n`,
    )
    const vitest = path.resolve(import.meta.dirname, '../../node_modules/vitest/vitest.mjs')
    const run = spawnSync(process.execPath, [vitest, 'run', '--root', root], { encoding: 'utf8' })
    expect(run.status, run.stdout + run.stderr).toBe(0)
    expect(run.stdout).toContain('1 passed')
  })

  const built = async (root: string) => {
    await build({ ...config(root), build: { ssr: 'src/server.ts' } })
    return (await import(pathToFileURL(path.join(root, 'dist/server.mjs')).href)).app
  }

  it('reaches start() from a vite build --ssr', async () => {
    expect(await status(await built(scaffold(serverApp).root))).toBe(404)
  })

  it('is typed by @sleekstack/start for a consumer', () => {
    const { root } = scaffold({
      ...serverApp,
      'consumer.ts': `import type { DiscoveredApp } from '@sleekstack/start'
import app from '${SERVER_APP}'
export const a: DiscoveredApp = app
// @ts-expect-error the app is typed, not any
export const n: number = app
`,
    })
    expect(typeErrors(root)).toEqual([])
  })

  const json = (body: unknown): RequestInit => ({
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

  it('serves a generated entry through start(): a referenced Schema, string codecs and the option chain', async () => {
    const { server, src, load } = await serve({ ...serverApp, ...controllerApp })
    const { app } = await server.ssrLoadModule(path.join(src, 'server.ts'))
    const call = async (url: string, init?: RequestInit) => {
      const response: Response = await app.fetch(new Request(`http://x.test${url}`, init))
      return [response.status, await response.text()]
    }
    // Decoded through the number and boolean codecs; encoded through the success Schema, which drops `hidden`.
    expect(await call('/users/7?tags=a&tags=b&full=true')).toEqual([200, '{"id":7,"tags":["a","b"],"full":true}'])
    // A failed decode reaches the wrap of app/_defaults.ts.
    expect(await call('/users/7.5e1')).toEqual([422, ''])
    expect(await call('/users/7?full=yes')).toEqual([422, ''])
    expect(await call('/users/7', json({ name: 'Ann' }))).toEqual([200, '{"id":7,"name":"Ann"}'])
    // The referenced `Name` is `Schema.NonEmptyString`.
    expect(await call('/users/7', json({ name: '' }))).toEqual([422, ''])
    // A `function*` Controller method runs as the Effect of its `Gen`.
    expect(await call('/users/7', { method: 'DELETE' })).toEqual([200, '{"deleted":7}'])
    // The module the entry came from.
    expect(await load(SERVER_APP)).toMatchInlineSnapshot(`
      "import { Schema, SchemaTransformation } from 'effect'
      import { bind, segments } from '@sleekstack/router'
      import * as $0 from "<root>/app/_defaults.ts"
      import * as $1 from "<root>/app/users/[id]/route.ts"
      import { Name as Name_2 } from "<root>/src/schemas.ts"
      const options = (file, m) => ({ file, wrap: m.wrap })
      const controllers = [
        { route: "/users/[id]", pattern: "/users/:id", methods: { GET: { run: $1.GET, params: Schema.Struct({ "id": Schema.String.check(Schema.isPattern(/^-?\\d+(\\.\\d+)?$/)).pipe(Schema.decodeTo(Schema.Finite, SchemaTransformation.numberFromString)) }), query: Schema.Struct({ "tags": Schema.optional(Schema.Union([Schema.Undefined, Schema.Array(Schema.String)])), "full": Schema.optional(Schema.Union([Schema.Undefined, Schema.Literals(['true', 'false']).pipe(Schema.decodeTo(Schema.Boolean, SchemaTransformation.transform({ decode: (s) => s === 'true', encode: String })))])) }), success: Schema.Struct({ "id": Schema.Number, "tags": Schema.Array(Schema.String), "full": Schema.Boolean }) }, PUT: { run: $1.PUT, params: Schema.Struct({ "id": Schema.String.check(Schema.isPattern(/^-?\\d+(\\.\\d+)?$/)).pipe(Schema.decodeTo(Schema.Finite, SchemaTransformation.numberFromString)) }), body: Schema.Struct({ "name": Name_2 }) }, DELETE: { run: $1.DELETE, params: Schema.Struct({ "id": Schema.String.check(Schema.isPattern(/^-?\\d+(\\.\\d+)?$/)).pipe(Schema.decodeTo(Schema.Finite, SchemaTransformation.numberFromString)) }), success: Schema.Struct({ "deleted": Schema.Number }) } }, options: [options("app/_defaults.ts", $0), options("app/users/[id]/route.ts", $1)] },
      ]
      export default {
        controllers,
      }
      const decode = (segment) => {
        try {
          return decodeURIComponent(segment)
        } catch {
          return segment
        }
      }
      export const isControllerPath = (pathname) => {
        const actual = segments(pathname).map(decode)
        return controllers.some((c) => bind(segments(c.pattern), actual) !== undefined)
      }
      "
    `)
  })

  it('serves a class Controller through start(): a per-request instance, the declared viewer from the wrap, HEAD, OPTIONS and 405, a defect as 500', async () => {
    const { server, src, load } = await serve({ ...serverApp, ...classControllerApp })
    const { app } = await server.ssrLoadModule(path.join(src, 'server.ts'))
    const call = async (url: string, init?: RequestInit) => {
      const response: Response = await app.fetch(new Request(`http://x.test${url}`, init))
      return [response.status, await response.text(), response.headers.get('allow')]
    }
    const viewer = { 'x-viewer': 'ann' }
    expect(await call('/users/7', { headers: viewer })).toEqual([200, '{"id":7,"by":"ann"}', null])
    expect(await call('/users/7')).toEqual([200, '{"id":7,"by":"anonymous"}', null])
    expect(await call('/users/x')).toEqual([422, '', null])
    const put = (name: string): RequestInit => ({
      ...json({ name }),
      headers: { ...viewer, 'content-type': 'application/json' },
    })
    expect(await call('/users/7', put('Bo'))).toEqual([200, '"ann names 7 Bo"', null])
    // The referenced `Name` is `Schema.NonEmptyString`.
    expect(await call('/users/7', put(''))).toEqual([422, '', null])
    expect(await call('/users/7', { method: 'HEAD' })).toEqual([200, '', null])
    const allow = 'GET, HEAD, PUT, DELETE, OPTIONS'
    expect(await call('/users/7', { method: 'OPTIONS' })).toEqual([204, '', allow])
    expect(await call('/users/7', { method: 'POST' })).toEqual([405, '', allow])
    expect(await call('/users/7', { method: 'DELETE' })).toEqual([500, '', null])
    expect(await load(SERVER_APP)).toMatch(
      /methods: \{ GET: \{ run: (\$\d+)\.default\.run\("GET"\), params: .*, PUT: \{ run: \1\.default\.run\("PUT"\), .*DELETE: \{ run: \1\.default\.run\("DELETE"\)/,
    )
  })

  it('fails the build on an invalid class Controller, also in a later build of the same plugin, and reports it at the dev load', async () => {
    const bad = {
      '../app/bad/route.ts': `import { Controller } from '@sleekstack/start'\nexport default class extends Controller() {\n  GET() {}\n}\n`,
    }
    const { root } = scaffold({ ...serverApp, ...classControllerApp })
    const plugins = [serverServices()]
    const ssr = () => build({ ...config(root), plugins, build: { write: false, ssr: 'src/server.ts' } })
    await ssr()
    fs.mkdirSync(path.join(root, 'app/bad'))
    fs.writeFileSync(path.join(root, 'app/bad/route.ts'), bad['../app/bad/route.ts'])
    await expect(ssr()).rejects.toThrow(`${root}/app/bad/route.ts:3 ControllerMethodShape`)
    fs.rmSync(base, { recursive: true, force: true })
    const { root: devRoot, load } = await serve({ ...serverApp, ...classControllerApp, ...bad })
    await expect(load(SERVER_APP)).rejects.toThrow(`${devRoot}/app/bad/route.ts:3 ControllerMethodShape`)
  })

  it('runs a Service file again on a dev reload without a duplicate key', async () => {
    const { server, src } = await serve({ ...serverApp, ...classControllerApp })
    const file = path.join(src, 'greeter.ts')
    const first = (await server.ssrLoadModule(file)).Greeter
    const env = server.environments.ssr
    env.moduleGraph.invalidateModule(env.moduleGraph.getModuleById(file)!)
    const again = (await server.ssrLoadModule(file)).Greeter
    expect(again).not.toBe(first)
  })

  it('writes the committed declaration of the fixture, which types a consumer', async () => {
    const { root, src, declaration } = await serve({ ...serverApp, ...controllerApp })
    expect(fs.readFileSync(declaration, 'utf8')).toBe(
      fs.readFileSync(path.join(CONTROLLER_APP, 'server.gen.d.ts'), 'utf8'),
    )
    fs.writeFileSync(
      path.join(src, 'consumer.ts'),
      `import { type ControllerModules, type Controllers, isControllerPath } from '${SERVER_APP}'
export const pattern: Controllers['/users/[id]'] = '/users/:id'
type Put = Parameters<ControllerModules['/users/[id]']['PUT']>[0]
export const put: Put = { params: { id: 1 }, body: { name: 'a' } }
// @ts-expect-error the id is a number
export const text: Put = { params: { id: '1' }, body: { name: 'a' } }
export const forwards: boolean = isControllerPath('/users/1')
// @ts-expect-error the Controller exports no POST
export type Post = ControllerModules['/users/[id]']['POST']
// A \`function*\` is typed as the Effect it runs.
export const deleted: import('effect').Effect.Effect<{ readonly deleted: number }> = (
  null as unknown as ControllerModules['/users/[id]']
).DELETE({ params: { id: 1 } })
`,
    )
    expect(typeErrors(root)).toEqual([])
  })

  it('carries the page router built from the file routes, which start() serves unless given its own', async () => {
    const page = (text: string) =>
      `import { jsx } from '@sleekstack/ui/jsx-runtime'\nexport default () => jsx('p', { children: ${JSON.stringify(text)} })\n`
    const { server, src } = await serve(
      {
        ...serverApp,
        '../app/page.ts': page('discovered'),
        'explicit.ts': `import { router } from '@sleekstack/router'
import { start } from '@sleekstack/start'
import { jsx } from '@sleekstack/ui/jsx-runtime'
const render = () => jsx('p', { children: 'explicit' })
export const app = start({ router: router({ table: { home: '/' }, pages: { home: { render } }, notFound: render }) })
`,
      },
      [routes(), serverServices()],
    )
    const html = async (file: string) => {
      const { app } = await server.ssrLoadModule(path.join(src, file))
      return (await app.fetch(new Request('http://x.test/'))).text()
    }
    expect(await html('server.ts')).toContain('>discovered<')
    expect(await html('explicit.ts')).toContain('>explicit<')
  })

  it('resolves the module in a vite build --ssr, and fails a client build reaching a Controller through it', async () => {
    const { root } = scaffold({
      ...serverApp,
      ...controllerApp,
      'main.ts': `import app from '${SERVER_APP}'\nconsole.log(app)\n`,
    })
    fs.writeFileSync(path.join(root, 'index.html'), '<script type="module" src="/src/main.ts"></script>')
    await expect(build({ ...config(root), build: { write: false } })).rejects.toThrow(
      /the server-only "app\/.+" is in the browser build: index\.html -> src\/main\.ts -> virtual:sleek\/server-app -> app\//,
    )
    const app = await built(root)
    expect(await (await app.fetch(new Request('http://x.test/users/7'))).text()).toBe('{"id":7,"tags":[],"full":false}')
  })

  it('forwards Controller paths to start() in dev, and leaves asset and module requests to Vite', async () => {
    const { server, src } = await serve({ ...serverApp, ...controllerFiles })
    const accepts = async (pathname: string): Promise<boolean> =>
      (await server.ssrLoadModule(SERVER_APP)).isControllerPath(pathname)
    const forwarded = ['/', '/files/a/b', '/posts/2', '/stats', '/users/', '/users/new', '/users/%E2%9C%93']
    const kept = ['/src/server.ts', '/@vite/client', '/@fs/x.ts', '/node_modules/.vite/deps/effect.js', '/favicon.ico']
    expect(await Promise.all([...forwarded, ...kept, '/files', '/posts', '/users/1/edit'].map(accepts))).toEqual([
      ...forwarded.map(() => true),
      ...kept.map(() => false),
      false,
      false,
      false,
    ])

    const middleware = devMiddleware(async () => (await server.ssrLoadModule(path.join(src, 'server.ts'))).app, accepts)
    const http = listen((req, res) => middleware(req, res, () => server.middlewares(req, res)))
    await new Promise<void>((r) => http.listen(0, r))
    try {
      const url = `http://localhost:${(http.address() as AddressInfo).port}`
      expect(await (await fetch(`${url}/users/1`)).text()).toBe('"user"')
      const module = await fetch(`${url}/src/server.ts`)
      expect([module.status, module.headers.get('content-type')]).toEqual([200, 'text/javascript'])
    } finally {
      http.close()
    }
  })
})

describe('Controller discovery', () => {
  const dirsOf = (root: string) => ({ appDir: `${root}/app` })

  it('names each Controller by its folder, in match order, with its _defaults.ts files outer first', async () => {
    const { root } = scaffold(controllerFiles)
    const found = await discoverControllers(dirsOf(root))
    expect(found.map((c) => [c.route, c.pattern, c.defaults.map((d) => path.relative(root, d))])).toEqual([
      ['/', '/', ['app/_defaults.ts']],
      ['/files/[...path]', '/files/*path', ['app/_defaults.ts']],
      ['/posts/[page]', '/posts/:page', ['app/_defaults.ts']],
      ['/(admin)/stats', '/stats', ['app/_defaults.ts']],
      ['/users', '/users', ['app/_defaults.ts', 'app/users/_defaults.ts']],
      ['/users/new', '/users/new', ['app/_defaults.ts', 'app/users/_defaults.ts']],
      ['/users/[id]', '/users/:id', ['app/_defaults.ts', 'app/users/_defaults.ts']],
    ])
    for (const c of found) expect(c.file).toBe(`${root}/app${c.route === '/' ? '' : c.route}/route.ts`)
  })

  it.each<[string, Record<string, string>, (root: string) => readonly string[]]>([
    [
      'an optional folder',
      { '../app/docs/[[lang]]/route.ts': '' },
      (r) => [`invalid Controller file ${r}/app/docs/[[lang]]/route.ts: folder "[[lang]]" is neither a name`],
    ],
    [
      'a splat that is not last',
      { '../app/[...rest]/x/route.ts': '' },
      (r) => [`invalid Controller file ${r}/app/[...rest]/x/route.ts: a [...splat] folder must be the last one`],
    ],
    [
      'a URL under /_sleek/',
      { '../app/(api)/_sleek/fn/route.ts': '' },
      (r) => [`invalid Controller file ${r}/app/(api)/_sleek/fn/route.ts: its URL would start with /_sleek/`],
    ],
    [
      'two Controllers whose paths differ only in param names',
      { '../app/users/[id]/route.ts': '', '../app/users/[name]/route.ts': '' },
      (r) => [
        'Controller files ',
        `${r}/app/users/[id]/route.ts`,
        `${r}/app/users/[name]/route.ts`,
        'both give path /users/:',
      ],
    ],
    [
      'a Controller and a page at one path',
      { '../app/(site)/about/[x]/route.ts': '', '../app/about/[slug]/page.tsx': 'export default 1\n' },
      (r) => [
        `Controller file ${r}/app/(site)/about/[x]/route.ts and page ${r}/app/about/[slug]/page.tsx both give path /about/:x`,
      ],
    ],
  ])('fails naming the file(s) for %s', async (_, extra, parts) => {
    const { root } = scaffold(extra)
    const error = await discoverControllers(dirsOf(root)).then(
      () => undefined,
      (e: Error) => e.message,
    )
    for (const part of parts(root)) expect(error).toContain(part)
  })

  describe('a client build that never imports the discovered app', () => {
    const client = (extra: Record<string, string>) => {
      const { root } = scaffold({ ...controllerFiles, 'main.ts': 'console.log(1)\n', ...extra })
      fs.writeFileSync(path.join(root, 'index.html'), '<script type="module" src="/src/main.ts"></script>')
      return { root, built: build({ ...config(root), build: { write: false } }) }
    }

    it('fails on an invalid Controller, naming it', async () => {
      const { root, built } = client({ '../app/docs/[[lang]]/route.ts': '' })
      await expect(built).rejects.toThrow(`invalid Controller file ${root}/app/docs/[[lang]]/route.ts`)
    })

    it('fails on two Controllers at one path, naming both', async () => {
      const { root, built } = client({ '../app/users/[name]/route.ts': '' })
      await expect(built).rejects.toThrow(
        `Controller files ${root}/app/users/[id]/route.ts and ${root}/app/users/[name]/route.ts both give path /users/:`,
      )
    })
  })

  it('declares each route name with its pattern beside the Server Services, for a TypeScript consumer', async () => {
    const { root, src, declaration } = await serve(controllerFiles)
    const text = fs.readFileSync(declaration, 'utf8')
    expect(text).toContain('Layer.Layer<never>')
    expect(text).toContain(`declare module '${SERVER_APP}' {`)
    fs.writeFileSync(
      path.join(src, 'consumer.ts'),
      `import type { DiscoveredApp } from '@sleekstack/start'
import app, { type Controllers } from '${SERVER_APP}'
export const a: DiscoveredApp = app
export const id: Controllers['/users/[id]'] = '/users/:id'
export const names: ReadonlyArray<keyof Controllers> = ['/', '/(admin)/stats', '/files/[...path]']
// @ts-expect-error a route name no Controller has
export const none: Controllers['/users/[name]'] = '/users/:name'
// @ts-expect-error the pattern is a literal
export const other: Controllers['/users/[id]'] = '/users/1'
`,
    )
    expect(typeErrors(root)).toEqual([])
  })

  it('emits method descriptions as server literals only', async () => {
    const { server, declaration } = await serve({
      '../app/named/route.ts': `import { Effect } from 'effect'
        /** Read "<text>" &
         * more. @remarks private */
        export const GET = () => Effect.void`,
      '../app/class/route.ts': `import { Controller, type Gen } from '@sleekstack/start'
        export default class extends Controller() {
          /** Delete <text>. */
          *DELETE(): Gen<void> {}
        }`,
    })
    const app = (await server.ssrLoadModule(SERVER_APP)).default
    expect(app.controllers).toMatchObject([
      { methods: { DELETE: { summary: 'Delete <text>.' } } },
      { methods: { GET: { summary: 'Read "<text>" & more.' } } },
    ])
    expect(fs.readFileSync(declaration, 'utf8')).not.toContain('<text>')
  })

  it('refreshes server metadata on comment-only edits and removal of the last error', async () => {
    const source = (doc: string, error = 'Missing') => `import {Effect, Schema} from 'effect'
      class Missing extends Schema.TaggedError<Missing>()('Missing', {secret: Schema.String}) {}
      ${doc}
      export const GET = (): Effect.Effect<void, ${error}> => Effect.void`
    const { server, root, load, declaration } = await serve({ '../app/info/route.ts': source('/** Original */') })
    const file = path.join(root, 'app/info/route.ts')
    const before = fs.readFileSync(declaration, 'utf8')
    const edit = async (text: string) => {
      fs.writeFileSync(file, text)
      server.watcher.emit('change', file)
      await new Promise((r) => setTimeout(r, 0))
      return load(SERVER_APP)
    }
    expect(await load(SERVER_APP)).toContain('Original')
    const revised = await edit(source('/** Revised */'))
    expect(revised).toContain('Revised')
    expect(revised).toContain('app/info/route.ts#Missing')
    expect(revised).not.toMatch(/Original|secret/)
    expect(await edit(source('', 'never'))).not.toMatch(/Revised|declaredErrors/)
    expect(fs.readFileSync(declaration, 'utf8')).toEqual(before)
  })

  it('invalidates the discovered app in every environment on a Controller or _defaults.ts added, removed, renamed or edited', async () => {
    const { server, root, load, declaration } = await serve(controllerFiles)
    for (const env of Object.values(server.environments)) await env.transformRequest(SERVER_APP)
    const spies = Object.values(server.environments).map((env) => vi.spyOn(env.moduleGraph, 'invalidateModule'))
    const reload = vi.spyOn(server.ws, 'send')
    /** Applies one file event and lets the plugin's rerun finish (the load waits on it). */
    const event = async (kind: 'add' | 'change' | 'unlink', file: string) => {
      const full = path.join(root, file)
      if (kind === 'unlink') fs.rmSync(full)
      else {
        fs.mkdirSync(path.dirname(full), { recursive: true })
        fs.writeFileSync(full, `export const at = ${Date.now()}\n`)
      }
      server.watcher.emit(kind, full)
      await new Promise((r) => setTimeout(r, 0))
      await load(SERVER_APP)
      await new Promise((r) => setTimeout(r, 0))
      // Vite also invalidates an edited file's importers, passing its own propagation arguments; the plugin passes the module only.
      const invalidated = spies.map((spy) => spy.mock.calls.filter((args) => args.length === 1).map(([mod]) => mod.id))
      const reloaded = reload.mock.calls.some(([payload]) => JSON.stringify(payload) === '{"type":"full-reload"}')
      for (const spy of spies) spy.mockClear()
      reload.mockClear()
      return { invalidated, reloaded }
    }
    const once = { invalidated: spies.map(() => [`\0${SERVER_APP}`]), reloaded: true }
    const declared = () => fs.readFileSync(declaration, 'utf8')

    expect(await event('add', 'app/tags/route.ts')).toEqual(once)
    expect(declared()).toContain('readonly "/tags": "/tags"')
    expect(await event('change', 'app/tags/route.ts')).toEqual(once)
    expect(await event('unlink', 'app/tags/route.ts')).toEqual(once)
    expect(await event('add', 'app/labels/route.ts')).toEqual(once)
    expect(declared()).toContain('readonly "/labels": "/labels"')
    expect(declared()).not.toContain('"/tags"')
    expect(await event('unlink', 'app/labels/route.ts')).toEqual(once)
    expect(declared()).not.toContain('"/labels"')
    expect(await event('change', 'app/users/_defaults.ts')).toEqual(once)
    expect(await event('add', 'app/(admin)/_defaults.ts')).toEqual(once)
    // An unrelated source changes nothing.
    expect(await event('add', 'src/other.ts')).toEqual({ invalidated: spies.map(() => []), reloaded: false })
  })

  it('keeps the previous declaration while a Controller is invalid, and the load reports its path', async () => {
    const { server, root, load, declaration } = await serve(controllerFiles)
    const before = fs.readFileSync(declaration, 'utf8')
    const invalid = path.join(root, 'app/[...rest]/x/route.ts')
    fs.mkdirSync(path.dirname(invalid), { recursive: true })
    fs.writeFileSync(invalid, '')
    server.watcher.emit('add', invalid)
    await new Promise((r) => setTimeout(r, 0))
    await expect(load(SERVER_APP)).rejects.toThrow(`invalid Controller file ${invalid}`)
    expect(fs.readFileSync(declaration, 'utf8')).toBe(before)

    fs.rmSync(invalid)
    server.watcher.emit('unlink', invalid)
    await new Promise((r) => setTimeout(r, 0))
    await expect(load(SERVER_APP)).resolves.toContain('export default')
    expect(fs.readFileSync(declaration, 'utf8')).toBe(before)
  })

  it.each([
    ['serverServices', (options: ServerServicesOptions) => [serverServices(options)]],
    ['sleekstack', sleekstack],
  ])('%s({ appDir: "lib" }) discovers the Controllers there', async (_, plugins) => {
    const { root, src } = scaffold({ 'main.ts': 'console.log(1)\n', '../lib/users/route.ts': '' })
    fs.writeFileSync(path.join(root, 'index.html'), '<script type="module" src="/src/main.ts"></script>')
    await build({ ...config(root), plugins: plugins({ appDir: 'lib' }), build: { write: false } })
    expect(fs.readFileSync(path.join(root, 'server.gen.d.ts'), 'utf8')).toContain('readonly "/users": "/users"')
  })
})

describe('RPC Files', () => {
  const localError = `import { Data, Effect } from 'effect'\nexport class Local extends Data.TaggedError('Local')<{}> {}\nexport const local = (): Effect.Effect<void, Local> => Effect.void\n`

  it('fail the build on a method whose error class is in a server-only file', async () => {
    const { root } = scaffold({ ...serverApp, ...rpcApp, '../server/bad.rpc.ts': localError })
    await expect(build({ ...config(root), build: { write: false, ssr: 'src/server.ts' } })).rejects.toThrow(
      `${root}/server/bad.rpc.ts:3 ServerFileInClientGraph`,
    )
  })

  it('generate the Tag, the registry entry, the implementation Layer and the client, sharing one Tag object', async () => {
    const { server, src, load } = await serve({ ...serverApp, ...rpcApp })
    expect(await load(RPC)).toBe(
      `import { Context } from 'effect'\nexport const Comments = Context.Service("Comments")\n`,
    )
    expect(await load(REGISTRY)).toMatch(
      /import \{ Comments as (Comments_\d+) \} from "virtual:sleek\/rpc"\n[^]*\{ tag: \1, methods: \{ "add": [^]*"delete": \{ input: Schema\.Number, success: Schema\.Void, error: taggedError\(CommentMissing_\d+, \{ "id": Schema\.Number \}\) \}/,
    )
    expect(await load(SERVER_APP)).toMatch(
      /layer: serviceLayer\(Comments_\d+, \{ "add": (\$\d+)\.add, "delete": \1\.delete, "list": \1\.list \}, \1\.wrap\), wrap: \1\.wrap, options: \1\.options \}/,
    )

    const { Context, Effect, Layer } = await server.ssrLoadModule('effect')
    const { Comments } = await server.ssrLoadModule(RPC)
    const registry: ReadonlyArray<{ tag: unknown }> = (await server.ssrLoadModule(REGISTRY)).default
    const { services } = (await server.ssrLoadModule(SERVER_APP)).default
    expect(registry.filter((e) => e.tag === Comments)).toHaveLength(1)
    expect(services.map((s: { entry: { tag: unknown } }) => s.entry.tag)).toEqual([Comments])
    expect(services[0].entry.tag).toBe(Comments)
    const client = await Effect.runPromise(Effect.scoped(Layer.build((await server.ssrLoadModule(CLIENT)).default)))
    expect(Object.keys(Context.getUnsafe(client, Comments)).sort()).toEqual(['add', 'delete', 'list'])

    // The wire id is <Service>.<method>; a cross-origin call is refused.
    const { app } = await server.ssrLoadModule(path.join(src, 'server.ts'))
    const call = async (id: string, body: unknown, origin = 'http://x.test') => {
      const response: Response = await app.fetch(
        new Request(`http://x.test/_sleek/fn/${id}`, {
          method: 'POST',
          headers: { origin },
          body: JSON.stringify(body),
        }),
      )
      return [response.status, await response.text()]
    }
    expect(await call('Comments.delete', 1)).toEqual([200, '{"_tag":"Success"}'])
    expect(await call('Comments.delete', 1)).toEqual([
      200,
      '{"_tag":"Failure","error":{"_tag":"CommentMissing","id":1}}',
    ])
    expect((await call('Comments.add', { body: '' }))[0]).toBe(400)
    expect((await call('Comments.add', { body: 'x' }, 'https://app.test'))[0]).toBe(403)
    expect(await call('Comments.add', { body: 'x' })).toEqual([200, '{"_tag":"Success","value":2}'])
    expect(await call('Comments.list', undefined)).toEqual([200, '{"_tag":"Success","value":[{"id":2,"body":"x"}]}'])
  })

  it("run the server directory's _defaults.ts wrap around every RPC method", async () => {
    const order = `import { Effect } from 'effect'
const mark = (tag) => (next) => Effect.tap(next, () => Effect.sync(() => (globalThis.wrapped ??= []).push(tag)))
`
    const { server, src } = await serve({
      ...serverApp,
      ...rpcApp,
      '../server/_defaults.ts': `${order}export const wrap = mark('defaults')\n`,
    })
    const { app } = await server.ssrLoadModule(path.join(src, 'server.ts'))
    const response: Response = await app.fetch(
      new Request('http://x.test/_sleek/fn/Comments.list', { method: 'POST', headers: { origin: 'http://x.test' } }),
    )
    expect([response.status, (globalThis as { wrapped?: string[] }).wrapped]).toEqual([200, ['defaults']])
  })

  it('write the committed declaration of the fixture, which types `yield* Comments` for a consumer', async () => {
    const { root, src, declaration } = await serve({ ...serverApp, ...rpcApp })
    expect(fs.readFileSync(declaration, 'utf8')).toBe(fs.readFileSync(path.join(RPC_APP, 'server.gen.d.ts'), 'utf8'))
    fs.writeFileSync(
      path.join(src, 'consumer.ts'),
      `import type { DecodeError } from '@sleekstack/start'
import type { NetworkError } from '@sleekstack/start/client'
import { Effect } from 'effect'
import { Comments } from '${RPC}'
import type { GeneratedServices } from '${SERVER_APP}'
import type { CommentMissing } from './comments'
export const removed: Effect.Effect<void, CommentMissing | NetworkError | DecodeError, Comments> = Effect.gen(function* () {
  const comments = yield* Comments
  return yield* comments.delete(1)
})
export const key: keyof GeneratedServices = 'Comments'
// @ts-expect-error the input is a number
export const text = Effect.flatMap(Comments, (c) => c.delete('1'))
// @ts-expect-error wrap is not a method
export const limit = Effect.map(Comments, (c) => c.wrap)
`,
    )
    expect(typeErrors(root)).toEqual([])
  })

  it('regenerate in dev on an RPC File added, renamed, edited or removed; an invalid one keeps the declaration and its load names the file', async () => {
    const { server, root, load, declaration } = await serve({ ...serverApp, ...rpcApp })
    for (const env of Object.values(server.environments))
      for (const id of [CLIENT, REGISTRY, RPC, SERVER_APP]) await env.transformRequest(id)
    const spies = Object.values(server.environments).map((env) => vi.spyOn(env.moduleGraph, 'invalidateModule'))
    /** Applies one file event and lets the plugin's rerun finish (the load waits on it); the ids it invalidated. */
    const event = async (kind: 'add' | 'change' | 'unlink', file: string, text = '') => {
      const full = path.join(root, file)
      if (kind === 'unlink') fs.rmSync(full)
      else fs.writeFileSync(full, text)
      server.watcher.emit(kind, full)
      await new Promise((r) => setTimeout(r, 0))
      await load(SERVER_APP).catch(() => undefined)
      await new Promise((r) => setTimeout(r, 0))
      // Vite also invalidates an edited file's importers, passing its own propagation arguments; the plugin passes the module only.
      const invalidated = spies.map((spy) => spy.mock.calls.filter((args) => args.length === 1).map(([mod]) => mod.id))
      for (const spy of spies) spy.mockClear()
      return invalidated
    }
    const counter = (n: number) =>
      `import { Effect } from 'effect'\nexport const count = (): Effect.Effect<number> => Effect.succeed(${n})\n`
    const every = spies.map(() => [CLIENT, REGISTRY, RPC, SERVER_APP].map((id) => `\0${id}`))
    const declared = () => fs.readFileSync(declaration, 'utf8')

    expect(await event('add', 'server/notes.rpc.ts', counter(1))).toEqual(every)
    expect(declared()).toContain('export const Notes:')
    expect(await event('change', 'server/notes.rpc.ts', counter(2))).toEqual(spies.map(() => [`\0${SERVER_APP}`]))
    await event('unlink', 'server/notes.rpc.ts')
    expect(await event('add', 'server/jots.rpc.ts', counter(1))).toEqual(every)
    expect(declared()).toContain('export const Jots:')
    expect(declared()).not.toContain('Notes')

    const before = declared()
    await event(
      'add',
      'server/bad.rpc.ts',
      `import { Effect } from 'effect'\nexport const loose = (x: any): Effect.Effect<void> => Effect.log(x)\n`,
    )
    for (const id of [RPC, CLIENT, SERVER_APP])
      await expect(load(id)).rejects.toThrow(`${root}/server/bad.rpc.ts:2 RpcMethodShape`)
    expect(declared()).toBe(before)
    // A method whose error class the RPC File declares: the client would import the server-only file, so no client.
    await event('change', 'server/bad.rpc.ts', localError)
    for (const id of [RPC, CLIENT, SERVER_APP])
      await expect(load(id)).rejects.toThrow(`${root}/server/bad.rpc.ts:3 ServerFileInClientGraph`)
    expect(declared()).toBe(before)
    expect(await event('unlink', 'server/bad.rpc.ts')).toEqual(every)
    expect(await event('unlink', 'server/jots.rpc.ts')).toEqual(every)
    expect(declared()).not.toContain('Jots')
  })
})

describe('Layer Files', () => {
  const get = async (app: { fetch: (request: Request) => Promise<Response> }) => {
    const response = await app.fetch(new Request('http://x.test/api/hello'))
    return [response.status, await response.text()]
  }

  it('compose into the discovered app by requirement, tests excluded', async () => {
    const { server, src, load } = await serve(layerApp)
    const code = await load(SERVER_APP)
    expect(code).toMatch(
      /get layer\(\) \{\n {4}return \(layer \?\?= Layer\.provideMerge\((default_\d+), Layer\.provideMerge\((default_\d+), (default_\d+)\)\)\)/,
    )
    const [, greeter, db, config] = code.match(
      /provideMerge\((default_\d+), Layer\.provideMerge\((default_\d+), (default_\d+)\)/,
    )!
    expect(code).toContain(`import { default as ${config} } from "<root>/modules/app/services/config.layer.ts"`)
    expect(code).toContain(`import { default as ${db} } from "<root>/modules/app/services/db.layer.ts"`)
    expect(code).toContain(`import { default as ${greeter} } from "<root>/src/greeter.layer.ts"`)
    expect(code).not.toContain('src/test/')
    const { app } = await server.ssrLoadModule(path.join(src, 'server.ts'))
    expect(await get(app)).toEqual([200, '"hello / hello, ann"'])
  })

  it('write the committed declaration of the fixture', async () => {
    const { declaration } = await serve(layerApp)
    expect(fs.readFileSync(declaration, 'utf8')).toBe(fs.readFileSync(path.join(LAYER_APP, 'server.gen.d.ts'), 'utf8'))
  })

  it('regenerate in dev on a Layer File added, edited or removed, and not on one under test/', async () => {
    const { server, root, load, declaration } = await serve(layerApp)
    for (const env of Object.values(server.environments)) await env.transformRequest(SERVER_APP)
    const spies = Object.values(server.environments).map((env) => vi.spyOn(env.moduleGraph, 'invalidateModule'))
    const event = async (kind: 'add' | 'change' | 'unlink', file: string, text = '') => {
      const full = path.join(root, file)
      if (kind === 'unlink') fs.rmSync(full)
      else fs.writeFileSync(full, text)
      server.watcher.emit(kind, full)
      await new Promise((r) => setTimeout(r, 0))
      await load(SERVER_APP).catch(() => undefined)
      await new Promise((r) => setTimeout(r, 0))
      const invalidated = spies.map((spy) => spy.mock.calls.filter((args) => args.length === 1).map(([mod]) => mod.id))
      for (const spy of spies) spy.mockClear()
      return invalidated
    }
    const app = spies.map(() => [`\0${SERVER_APP}`])
    const none = spies.map(() => [])
    const extra = (greeting: string) =>
      `import { Layer } from 'effect'\nimport { Db } from './tags'\nexport default Layer.succeed(Db, { greeting: '${greeting}' })\n`
    const declared = () => fs.readFileSync(declaration, 'utf8')

    expect(await event('change', 'src/test/db.layer.ts', extra('other'))).toEqual(none)
    expect(
      await event(
        'change',
        'modules/app/services/db.layer.ts',
        `${fs.readFileSync(path.join(root, 'modules/app/services/db.layer.ts'), 'utf8')}\n`,
      ),
    ).toEqual(app)
    expect(
      await event('add', 'src/extra.layer.ts', `import { Layer } from 'effect'\nexport default Layer.empty\n`),
    ).toEqual(app)

    const before = declared()
    await event('change', 'src/extra.layer.ts', 'export default 1\n')
    await expect(load(SERVER_APP)).rejects.toThrow(`${root}/src/extra.layer.ts:1 ServerFileShape`)
    expect(declared()).toBe(before)
    expect(await event('unlink', 'src/extra.layer.ts')).toEqual(app)
  })
})
