import * as fs from 'node:fs'
import * as path from 'node:path'
import type {
  AnalyzeError,
  AppDirs,
  ControllerDecl,
  PropertySchema,
  TaggedErrorSchema,
  TypeSchema,
} from '@sleekstack/analyze'
import { type Environment, loadEnv, normalizePath, type Plugin } from 'vite'
import { BROWSER_ERRORS, devOverlay } from './dev-overlay.js'
import { matchOrder, type RoutesOptions, scan, sortKey } from './routes.js'

/**
 * Where the Server Service modules' types go, and where the server code lives. `appDir` holds the Controllers
 * (`route.ts`) beside the pages, whose paths a Controller must not repeat.
 */
export interface ServerServicesOptions extends RoutesOptions {
  /** The declaration of `virtual:sleek/server`, `virtual:sleek/server-registry`, `virtual:sleek/server-app` and `virtual:sleek/rpc`, relative to the Vite root. Default `server.gen.d.ts`. */
  readonly serverDeclaration?: string
  /** The server directory, relative to the Vite root: the RPC Files (`*.rpc.ts`) and nothing else. Default `server`. */
  readonly serverDir?: string
  /** The modules directory, relative to the Vite root. A module's `services/` folder is server-only. Default `modules`. */
  readonly modulesDir?: string
}

const CLIENT = 'virtual:sleek/server'
const REGISTRY = 'virtual:sleek/server-registry'
/** The generated Tags, one per RPC File: client-safe, so pages import them. */
const RPC = 'virtual:sleek/rpc'
const MODULES = [CLIENT, REGISTRY, RPC]
/** The discovered app `start()` reads. */
const SERVER_APP = 'virtual:sleek/server-app'
const CONTROLLER = /\/route\.ts$/
const DEFAULTS = '_defaults.ts'
const RPC_FILE = /\.rpc\.ts$/
/** A Layer File: found anywhere in the TypeScript program but tests, by the analyzer's Layer File pass. */
const LAYER_FILE = /\.layer\.ts$/
/** The app directory's files that the discovered app imports by name, beside the Controllers. */
const RESERVED = new Set([DEFAULTS])
const GROUP = /^\(.+\)$/
const VIRTUAL = [...MODULES, SERVER_APP].join('|')
/**
 * `@sleekstack/start` imports a stand-in for the discovered app (nothing discovered) as `./discovered` from here. The
 * redirect needs Vite to process `start`, as it must anyway: its dist is not loadable by Node alone (extensionless
 * relative imports), so an externalized `start` fails to load rather than missing the discovered app.
 */
const START_MODULE = /[\\/]start[\\/](?:dist|src)[\\/]start\.[jt]s$/
const STAND_IN = './discovered.js'
/** Generated code imports it; ui-vite itself never does. */
const START_CLIENT = '@sleekstack/start/client'
const SOURCE = /\.[cm]?[jt]sx?$/
/** The prefix of the variables the browser gets through `import.meta.env`, unless the config sets `envPrefix`. */
export const PUBLIC_PREFIX = 'PUBLIC_'
// What Vite itself puts in `import.meta.env`, and the one `process.env` read it replaces in a browser build.
const BUILT_IN_ENV = new Set(['MODE', 'BASE_URL', 'PROD', 'DEV', 'SSR'])

/**
 * The first server variable `code` reads, with its line: an `import.meta.env.X` without one of the public `prefixes`,
 * or any `process.env` read but `NODE_ENV`.
 */
export const serverEnvRead = (
  code: string,
  prefixes: ReadonlyArray<string>,
): { readonly name: string; readonly line: number } | undefined => {
  for (const m of code.matchAll(/\bimport\.meta\.env\.(\w+)|\bprocess\.env\b(?:\.(\w+))?/g)) {
    const [, meta, proc] = m
    const ok = meta ? BUILT_IN_ENV.has(meta) || prefixes.some((p) => meta.startsWith(p)) : proc === 'NODE_ENV'
    if (!ok)
      return {
        name: meta ? `import.meta.env.${meta}` : `process.env${proc ? `.${proc}` : ''}`,
        line: code.slice(0, m.index).split('\n').length,
      }
  }
  return undefined
}

/** A Server Service as the generator needs it: its Tag (a `virtual:sleek/rpc` export) and its methods' Schemas. */
interface Contract {
  readonly name: string
  readonly file: string
  readonly methods: ReadonlyArray<{
    readonly name: string
    readonly schema: {
      readonly input: TypeSchema
      readonly success: TypeSchema
      readonly error: readonly TaggedErrorSchema[]
    }
  }>
}

/**
 * Names the export `name` of `file` (relative to the tsconfig directory, or absolute) in the generated module; `'*'`
 * names the whole module.
 */
type Alias = (file: string, name: string) => string

/** `alias` over one import map, and the map's import lines, each file absolute under `root`. */
const importMap = (root: string) => {
  const names = new Map<string, string>()
  let lines = ''
  const alias: Alias = (file, name) => {
    const from = JSON.stringify(file === RPC ? RPC : normalizePath(path.resolve(root, file)))
    const key = `${from}#${name}`
    let as = names.get(key)
    if (as === undefined) {
      // `$<n>` never equals a `<name>_<n>`.
      as = name === '*' ? `$${names.size}` : `${name}_${names.size}`
      names.set(key, as)
      lines += name === '*' ? `import * as ${as} from ${from}\n` : `import { ${name} as ${as} } from ${from}\n`
    }
    return as
  }
  return { alias, imports: () => lines }
}

const PRIMITIVE = {
  string: 'String',
  number: 'Number',
  boolean: 'Boolean',
  null: 'Null',
  undefined: 'Undefined',
  void: 'Void',
}
/** A path or query value read from its text: a finite decimal (no `NaN`, `Infinity`, hex or exponent); `true` or `false`. */
const FROM_STRING = {
  number:
    'Schema.String.check(Schema.isPattern(/^-?\\d+(\\.\\d+)?$/)).pipe(Schema.decodeTo(Schema.Finite, SchemaTransformation.numberFromString))',
  boolean:
    "Schema.Literals(['true', 'false']).pipe(Schema.decodeTo(Schema.Boolean, SchemaTransformation.transform({ decode: (s) => s === 'true', encode: String })))",
}

/** JSON drops an `undefined` property, so a property that may be `undefined` may also be absent on the wire. */
const mayBeUndefined = (t: TypeSchema): boolean =>
  t.kind === 'undefined' || (t.kind === 'union' && t.members.some(mayBeUndefined))

const fields = (props: readonly PropertySchema[], alias: Alias): string =>
  props.length
    ? `{ ${props
        .map((p) => {
          const type = printSchema(p.type, alias)
          return `${JSON.stringify(p.name)}: ${p.optional || mayBeUndefined(p.type) ? `Schema.optional(${type})` : type}`
        })
        .join(', ')} }`
    : '{}'

/** The Schema source of a Type to Schema description; a tagged error class and a referenced Schema are named through `alias`. */
export const printSchema = (t: TypeSchema | TaggedErrorSchema, alias: Alias): string => {
  switch (t.kind) {
    case 'literal':
      return `Schema.Literal(${JSON.stringify(t.value)})`
    case 'union':
      return `Schema.Union([${t.members.map((m) => printSchema(m, alias)).join(', ')}])`
    case 'array': {
      const array = `Schema.Array(${printSchema(t.element, alias)})`
      return t.readonly ? array : `Schema.mutable(${array})`
    }
    case 'record': {
      const record = `Schema.Record(Schema.String, ${printSchema(t.value, alias)})`
      return t.readonly ? record : `Schema.mutable(${record})`
    }
    case 'object':
      return `Schema.Struct(${fields(t.properties, alias)})`
    case 'taggedError':
      return t.schema ? alias(t.file, t.name) : `taggedError(${alias(t.file, t.name)}, ${fields(t.fields, alias)})`
    case 'ref':
      return alias(t.file, t.name)
    default:
      return 'codec' in t && t.codec ? FROM_STRING[t.kind] : `Schema.${PRIMITIVE[t.kind]}`
  }
}

const errorSchema = (errors: readonly TaggedErrorSchema[], alias: Alias) =>
  errors.length === 0
    ? ''
    : `, error: ${errors.length === 1 ? printSchema(errors[0]!, alias) : `Schema.Union([${errors.map((e) => printSchema(e, alias)).join(', ')}])`}`

/** One registry entry (`ServerServiceEntry` of `@sleekstack/start`) as an expression. */
const entryCode = (c: Contract, alias: Alias) =>
  `{ tag: ${alias(c.file, c.name)}, methods: { ${c.methods
    .map(
      ({ name, schema }) =>
        `${JSON.stringify(name)}: { input: ${printSchema(schema.input, alias)}, success: ${printSchema(schema.success, alias)}${errorSchema(schema.error, alias)} }`,
    )
    .join(', ')} } }`

/** The registry entries as module code, importing each Tag from `virtual:sleek/rpc` and each error class from its file. */
const entriesCode = (contracts: readonly Contract[], root: string) => {
  const { alias, imports } = importMap(root)
  // Before `imports()`: printing the entries fills the import map.
  const entries = contracts.map((c) => `  ${entryCode(c, alias)},\n`).join('')
  return `import { Schema, SchemaTransformation } from 'effect'
import { serverClients, taggedError } from '${START_CLIENT}'
${imports()}const entries = [
${entries}]
`
}

/** The `import()` type of the absolute `file` from the declaration's directory `dir`. */
const importType = (dir: string, file: string) => {
  const rel = path.posix.relative(dir, normalizePath(file)).replace(SOURCE, '')
  return `import(${JSON.stringify(rel.startsWith('.') ? rel : `./${rel}`)})`
}

/** The type of a Controller module as `ControllerModules` names it: its methods as Effect functions, a class's or not. */
const moduleType = (dir: string, file: string, kind: 'functions' | 'class') =>
  kind === 'class'
    ? `import('@sleekstack/start').ControllerMethodsOf<typeof ${importType(dir, file)}.default>`
    : `import('@sleekstack/start').ControllerFunctionsOf<typeof ${importType(dir, file)}>`

/**
 * The generated Tags' types: each Tag's service is its RPC File's methods with `R` erased and `NetworkError |
 * DecodeError` added (`GeneratedServiceShape`), and each Tag's key is a `GeneratedServices` member of the discovered app.
 */
const rpcDeclaration = (rpc: readonly RpcService[], dir: string) => {
  if (rpc.length === 0) return ''
  const tags = rpc.map(({ contract: { name, methods }, file }) => {
    const picked = methods.map((m) => JSON.stringify(m.name)).join(' | ') || 'never'
    const shape = `Pick<typeof ${importType(dir, file)}, ${picked}>`
    return `
  export interface ${name} {
    readonly '${RPC}': ${JSON.stringify(name)}
  }
  export const ${name}: import('effect').Context.Service<${name}, import('@sleekstack/start').GeneratedServiceShape<${shape}>>`
  })
  return `declare module '${RPC}' {${tags.join('')}
}
declare module '${SERVER_APP}' {
  /** Each generated Server Service Tag, by key. */
  export interface GeneratedServices {${rpc.map(({ contract: { name } }) => `\n    readonly ${name}: import('${RPC}').${name}`).join('')}
  }
}
`
}

/** The modules' types, each Tag named by `import()` from `virtual:sleek/rpc`. */
const declarationOf = (rpc: readonly RpcService[], dir: string) => {
  const generated = rpc.map((s) => `import('${RPC}').${s.contract.name}`)
  const tags = generated.join(' | ') || 'never'
  const classes = generated.map((t) => `typeof ${t}`).join(' | ') || 'never'
  return `declare module '${CLIENT}' {
  const layer: import('effect').Layer.Layer<${tags}>
  export default layer
}
declare module '${REGISTRY}' {
  const services: ReadonlyArray<import('${START_CLIENT}').ServerServiceEntryOf<${classes}>>
  export default services
}
${rpcDeclaration(rpc, dir)}`
}

/** What the RPC Files give: the client-side modules and their declaration, or the error that fails every load. */
type Generated =
  | {
      readonly client: string
      readonly registry: string
      readonly rpc: string
      readonly declaration: string
      readonly empty: boolean
    }
  | { readonly error: string }

let analyzerModule: Promise<typeof import('@sleekstack/analyze')> | undefined
/** `@sleekstack/analyze`, loaded once through jiti as `analyze.ts` does (it ships as TypeScript source). */
const analyzer = () =>
  (analyzerModule ??= import('jiti').then(({ createJiti }) =>
    createJiti(import.meta.url).import<typeof import('@sleekstack/analyze')>('@sleekstack/analyze'),
  ))

/** The load error for analyzer `errors` about `what`, each at its file:line. */
const failed = (what: string, errors: readonly AnalyzeError[], root: string) =>
  `sleekstack: ${what} have ${errors.length} error(s):\n${errors
    .map((e) => `${path.resolve(root, e.file)}:${e.line} ${e.code}: ${e.message}`)
    .join('\n')}`

/** A generated Server Service: its entry (the Tag is `virtual:sleek/rpc`'s) and its RPC File, absolute. */
interface RpcService {
  readonly contract: Contract
  readonly file: string
}

/** The RPC Files' services and the code of `virtual:sleek/rpc`, or the error that fails every load. */
type Rpcs =
  | { readonly services: readonly RpcService[]; readonly code: string; readonly defaults?: string }
  | { readonly error: string }

/** The `_defaults.ts` files among `files` from `appDir` down to a file's directory, outer first; none outside it. */
const defaultsChain = (appDir: string, files: readonly string[]) => {
  const defaults = new Set(files.filter((f) => path.posix.basename(f) === DEFAULTS))
  return (file: string) => {
    const rel = path.posix.relative(appDir, path.posix.dirname(file))
    if (rel.split('/')[0] === '..' || path.isAbsolute(rel)) return []
    const dirs = rel ? rel.split('/') : []
    return ['', ...dirs.map((_, i) => dirs.slice(0, i + 1).join('/'))]
      .map((d) => path.posix.join(appDir, d, DEFAULTS))
      .filter((f) => defaults.has(f))
  }
}

/**
 * The analyzer's RPC pass over the tsconfig at `project` (`root` is its directory), run only when a file is under
 * `serverDir`, which holds nothing else. Throws naming an RPC File the analyzer did not read.
 */
const readRpc = async (project: string, root: string, serverDir: string, dirs: AppDirs): Promise<Rpcs> => {
  const files = filesUnder(serverDir)
  if (files.length === 0) return { services: [], code: '' }
  const sources = files.filter((f) => RPC_FILE.test(f))
  const defaults = files.find((f) => f === path.posix.join(serverDir, DEFAULTS))
  const { analyzeRpc } = await analyzer()
  const report = analyzeRpc({ project, serverDir: path.relative(root, serverDir), ...relativeDirs(root, dirs) })
  // Every code fails: a Schema or error class in a server-only file omits its method, leaving the client without it.
  if (report.errors.length) return { error: failed('RPC Files', report.errors, root) }
  const services = report.services.map(({ name, file: relative, methods }) => ({
    contract: { name, file: RPC, methods: methods.map((m) => ({ name: m.name, schema: m.schema })) },
    file: normalizePath(path.resolve(root, relative)),
  }))
  const read = new Set(services.map((s) => s.file))
  const unread = sources.find((f) => !read.has(f))
  if (unread)
    throw new Error(
      `sleekstack: RPC File ${unread} is not in the TypeScript project of the Vite root, so its methods cannot be read; include it in tsconfig.json`,
    )
  const tags = services.map(
    (s) => `export const ${s.contract.name} = Context.Service(${JSON.stringify(s.contract.name)})\n`,
  )
  return { services, code: `import { Context } from 'effect'\n${tags.join('')}`, ...(defaults && { defaults }) }
}

/** The analyzer's Layer File pass over the tsconfig at `project` (`root` is its directory): the files in composition order, absolute. */
const readLayerFiles = async (project: string, root: string): Promise<readonly string[] | { error: string }> => {
  // No TypeScript program, no Layer Files: an app without a tsconfig still serves its discovered app.
  if (!fs.existsSync(project)) return []
  const { analyzeLayerFiles } = await analyzer()
  const { layerFiles, errors } = analyzeLayerFiles({ project })
  if (errors.length) return { error: failed('Layer Files', errors, root) }
  return layerFiles.map((f) => normalizePath(path.resolve(root, f.file)))
}

/** A discovered Controller: its file, route name, URL pattern and the `_defaults.ts` files above it, outer first. */
export interface DiscoveredController {
  readonly file: string
  readonly route: string
  readonly pattern: string
  readonly defaults: readonly string[]
}

/** The files under `dir`, none when it does not exist. Sorted: only Node lists a folder in order, not thence. */
const filesUnder = (dir: string) =>
  (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort() : []).map((f) =>
    normalizePath(path.join(dir, f)),
  )

/**
 * The Controllers (`route.ts`) under the app directory in match order, with the route derivation of
 * `@sleekstack/analyze`, each with every `_defaults.ts` from `appDir` down to its folder. Paths are absolute. Throws
 * naming the file for an invalid folder, a splat folder that is not last, or a URL under the reserved `/_sleek/` (a
 * `_sleek` folder, private otherwise); and naming both files for two Controllers, or a Controller and a page, at one
 * path.
 */
export const discoverControllers = async ({ appDir }: { readonly appDir: string }): Promise<DiscoveredController[]> => {
  const files = filesUnder(appDir)
  const sources = files.filter((f) => CONTROLLER.test(f))
  if (sources.length === 0) return []
  const { controllerRoute } = await analyzer()
  const defaultsOf = defaultsChain(appDir, files)
  const controllers = sources
    .flatMap((file) => {
      const route = controllerRoute(appDir, file)
      if (route) return [{ file, route: route.route, pattern: route.pattern, defaults: defaultsOf(file) }]
      const [top] = path.posix
        .relative(appDir, file)
        .split('/')
        .slice(0, -1)
        .filter((s) => !GROUP.test(s))
      if (top === '_sleek')
        throw new Error(
          `sleekstack: invalid Controller file ${file}: its URL would start with /_sleek/, which is reserved`,
        )
      return []
    })
    .sort((a, b) => matchOrder(a.pattern, b.pattern))
  const byPath = new Map<string, DiscoveredController>()
  for (const c of controllers) {
    const other = byPath.get(sortKey(c.pattern))
    if (other) throw new Error(`sleekstack: Controller files ${other.file} and ${c.file} both give path ${c.pattern}`)
    byPath.set(sortKey(c.pattern), c)
  }
  for (const page of scan(appDir).found) {
    const c = byPath.get(sortKey(page.path))
    if (c) throw new Error(`sleekstack: Controller file ${c.file} and page ${page.file} both give path ${c.pattern}`)
  }
  return controllers
}

/** A Controller as the generator needs it, by the analyzer's Controller pass: its form and methods. */
type ControllerRead = Pick<ControllerDecl, 'kind' | 'methods'>

/** `dirs` relative to `root`, as the analyzer's options take them. */
const relativeDirs = (root: string, { appDir, modulesDir }: AppDirs) => ({
  appDir: path.relative(root, appDir),
  modulesDir: path.relative(root, modulesDir),
})

/** The analyzer's Controller pass over the tsconfig at `project`: each Controller by route name. */
const readControllers = async (project: string, root: string, dirs: AppDirs) => {
  const { analyzeControllers } = await analyzer()
  const { controllers, errors } = analyzeControllers({ project, ...relativeDirs(root, dirs) })
  const methods = new Map(controllers.map((c) => [c.route, c]))
  return { methods, errors }
}

/** `params` and `query` are always given, so an optional one decodes as its defined members. */
const defined = (t: TypeSchema): TypeSchema => {
  if (t.kind !== 'union') return t
  const members = t.members.filter((m) => m.kind !== 'undefined')
  return members.length === 1 ? members[0]! : { kind: 'union', members }
}

/**
 * The discovered app's module: each Controller's entry (`ControllerEntry` of `@sleekstack/start`), with its methods'
 * Schemas from `read` and its `wrap` chain from the files' exports (a class Controller's `run` is its class's static
 * `run`, which builds the instance per request); each RPC File's service (`DiscoveredService`: its entry and its
 * implementation Layer from `serviceLayer` over the file's methods and `wrap`); the Layer Files' `layer`, each over the
 * ones before it (composition order); the page router over `virtual:sleekstack/routes` when `pages` is given; the
 * root `middleware` file's default export when there is one; and `isControllerPath`, the dev servers' forwarding
 * predicate. Throws naming a Controller the analyzer did not read.
 */
const appCode = (
  controllers: readonly DiscoveredController[],
  read: ReadonlyMap<string, ControllerRead>,
  pages: { readonly notFound: boolean } | undefined,
  root: string,
  rpc: readonly RpcService[],
  layerFiles: readonly string[],
  middleware: string | undefined,
  rpcDefaults?: string,
): string => {
  if (controllers.length === 0 && !pages && rpc.length === 0 && layerFiles.length === 0 && !middleware)
    return 'export default { controllers: [] }\nexport const isControllerPath = () => false\n'
  const { alias, imports } = importMap(root)
  const entries = controllers.map((c) => {
    const controller = read.get(c.route)
    if (!controller)
      throw new Error(
        `sleekstack: Controller file ${c.file} is not in the TypeScript project of the Vite root, so its methods cannot be read; include it in tsconfig.json`,
      )
    // A class Controller's method runs on a per-request instance through the class's static `run`.
    const run = (name: string) =>
      controller.kind === 'class'
        ? `${alias(c.file, '*')}.default.run(${JSON.stringify(name)})`
        : `${alias(c.file, '*')}.${name}`
    const method = ({ name, schema, summary, declaredErrors }: ControllerRead['methods'][number]) => {
      const parts = schema.input.kind === 'object' ? schema.input.properties : []
      const part = (p: PropertySchema) =>
        `, ${p.name}: ${printSchema(p.name === 'body' ? p.type : defined(p.type), alias)}`
      const success = schema.success ? `, success: ${printSchema(schema.success, alias)}` : ''
      const failures = declaredErrors ? `, declaredErrors: ${JSON.stringify(declaredErrors)}` : ''
      const description = summary ? `, summary: ${JSON.stringify(summary)}` : ''
      return `${name}: { run: ${run(name)}${parts.map(part).join('')}${success}${description}${failures} }`
    }
    const chain = [...c.defaults, c.file].map(
      (f) => `options(${JSON.stringify(normalizePath(path.relative(root, f)))}, ${alias(f, '*')})`,
    )
    return `  { route: ${JSON.stringify(c.route)}, pattern: ${JSON.stringify(c.pattern)}, methods: { ${controller.methods.map(method).join(', ')} }, options: [${chain.join(', ')}] },\n`
  })
  const services = rpc.map(({ contract, file }) => {
    const own = alias(file, '*')
    const methods = contract.methods.map((m) => `${JSON.stringify(m.name)}: ${own}.${m.name}`).join(', ')
    // The server directory's `_defaults.ts` wrap runs outside the file's own.
    const wrap = rpcDefaults ? `rpcWrap(${alias(rpcDefaults, '*')}.wrap, ${own}.wrap)` : `${own}.wrap`
    return `      { entry: ${entryCode(contract, alias)}, layer: serviceLayer(${alias(RPC, contract.name)}, { ${methods} }, ${wrap}), wrap: ${wrap}, options: ${own}.options },\n`
  })
  // `Layer.provideMerge(next, before)`: each Layer File gets what the files before it provide.
  const layer = layerFiles
    .map((f) => alias(f, 'default'))
    .reduce<string | undefined>((before, next) => (before ? `Layer.provideMerge(${next}, ${before})` : next), undefined)
  const notFound = pages?.notFound ? 'routes.notFound' : '() => jsx(Fragment, {})'
  const run = middleware ? alias(middleware, 'default') : undefined
  return `import { ${layer ? 'Layer, ' : ''}Schema, SchemaTransformation } from 'effect'
import { bind, ${pages ? 'router, ' : ''}segments } from '@sleekstack/router'
${rpc.length ? `import { serviceLayer } from '@sleekstack/start'\nimport { taggedError } from '${START_CLIENT}'\n` : ''}${pages ? `import * as routes from 'virtual:sleekstack/routes'\n` : ''}${pages && !pages.notFound ? `import { Fragment, jsx } from '@sleekstack/ui/jsx-runtime'\n` : ''}${imports()}const options = (file, m) => ({ file, wrap: m.wrap })
${rpcDefaults && rpc.length ? 'const rpcWrap = (outer, inner) => (outer && inner ? (next, request) => outer(inner(next, request), request) : (outer ?? inner))\n' : ''}const controllers = [
${entries.join('')}]
${pages ? 'let built\n' : ''}${rpc.length ? 'let services\n' : ''}${layer ? 'let layer\n' : ''}export default {
  controllers,
${run ? `  middleware: ${run},\n` : ''}${layer ? `  get layer() {\n    return (layer ??= ${layer})\n  },\n` : ''}${
    // Built on first read: `@sleekstack/start` is still evaluating while it imports this module.
    rpc.length ? `  get services() {\n    return (services ??= [\n${services.join('')}    ])\n  },\n` : ''
  }${pages ? `  get router() {\n    return (built ??= router({ table: routes.table, pages: routes.pages, notFound: ${notFound} }))\n  },\n` : ''}}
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
`
}

/** The root `middleware.ts` (or `.tsx`), run by `start` before HTTP routing, when the app has one. */
const middlewareFile = (root: string) =>
  ['middleware.ts', 'middleware.tsx'].map((f) => normalizePath(path.join(root, f))).find((f) => fs.existsSync(f))

/** The discovered Controllers and the module serving them, or the error that fails the discovered app's load. */
type Discovered =
  | {
      readonly controllers: readonly DiscoveredController[]
      /** The route names of the class Controllers. */
      readonly classes: readonly string[]
      readonly layerFiles: readonly string[]
      readonly code: string
    }
  | { readonly error: string }

/** The Controllers section of the declaration: each route name's URL pattern, in match order, and module. */
const controllersDeclaration = (
  controllers: readonly DiscoveredController[],
  classes: readonly string[],
  dir: string,
) => {
  if (controllers.length === 0) return ''
  const entries = (value: (c: DiscoveredController) => string) =>
    controllers.map((c) => `\n    readonly ${JSON.stringify(c.route)}: ${value(c)}`).join('')
  return `declare module '${SERVER_APP}' {
  /** The URL pattern of each discovered Controller by its route name, in match order. */
  export interface Controllers {${entries((c) => JSON.stringify(c.pattern))}
  }
  /** The module of each discovered Controller by its route name. */
  export interface ControllerModules {${entries((c) => moduleType(dir, c.file, classes.includes(c.route) ? 'class' : 'functions'))}
  }
  /** Whether a discovered Controller's pattern matches \`pathname\`, so a dev server forwards it to \`start\`. */
  export const isControllerPath: (pathname: string) => boolean
}
`
}

/**
 * Serves the modules an app's server code turns into:
 *
 * - `virtual:sleek/rpc`: one Tag per RPC File (`*.rpc.ts` under `serverDir`), `Context.Service(<name>)`, the one Tag
 *   object pages and server code import.
 * - `virtual:sleek/server` (default export: `serverClients(...)`, a Layer providing every RPC Tag over the wire) and
 *   `virtual:sleek/server-registry` (default export: the entries for `start({ services })`).
 * - `virtual:sleek/server-app`, the discovered app (`DiscoveredApp` of `@sleekstack/start`) that `start()` loads in place
 *   of its stand-in: the Controllers under `appDir` with their `_defaults.ts` chains, each RPC File's service
 *   Layer (`serviceLayer` over its methods and `wrap`), the Layer Files (`*.layer.ts`, tests excluded) composed by
 *   requirement, the page router from `virtual:sleekstack/routes` when the file-routes plugin is present, and
 *   `isControllerPath(pathname)` for dev servers.
 *
 * The analyzer reads every method's Schemas from its written signature; an analyzer error fails the load naming
 * file:line, never a partial client. The modules' types go to `serverDeclaration`, rewritten only when its text changes.
 * A server-only file (`SERVER_ONLY` of `@sleekstack/analyze`) loaded in a client environment fails the build or the dev
 * load, naming the import chain, unless the chain starts at a test. In dev, a change that changes the generated code, or
 * an edit to a Controller, RPC File, `_defaults.ts` or Layer File, invalidates the modules and reloads the page.
 *
 * The `.env` files of the mode (`.env`, `.env.local`, `.env.<mode>`, `.env.<mode>.local`) fill `process.env` for the
 * server code, all variables and not only public ones, never over one the environment already sets. The browser gets
 * only `PUBLIC_` variables (`envPrefix`, unless the config sets its own) through `import.meta.env`: an app file in the
 * client environment reading another (`import.meta.env.X`, or `process.env` but `NODE_ENV`) fails the build or the
 * dev load, naming file:line. Tests are exempt.
 */
export const serverServices = (options: ServerServicesOptions = {}): Plugin => {
  let project = ''
  let root = ''
  let envPrefixes: ReadonlyArray<string> = [PUBLIC_PREFIX]
  let serverDir = ''
  let appDir = ''
  let modulesDir = ''
  let declarationFile = ''
  /** Whether `virtual:sleekstack/routes` is served: the file-routes plugin is in the config. */
  let routed = false
  let generated: Promise<Generated> | undefined
  let discovered: Promise<Discovered> | undefined
  let rpcs: Promise<Rpcs> | undefined
  const rpcRead = () =>
    (rpcs ??= readRpc(project, root, serverDir, { appDir, modulesDir }).catch((cause: unknown) => ({
      error: cause instanceof Error ? cause.message : String(cause),
    })))
  const discover = async (): Promise<Discovered> => {
    try {
      const controllers = await discoverControllers({ appDir })
      const { methods, errors } = controllers.length
        ? await readControllers(project, root, { appDir, modulesDir })
        : { methods: new Map<string, ControllerRead>(), errors: [] }
      if (errors.length) return { error: failed('Controllers', errors, root) }
      const r = await rpcRead()
      if ('error' in r) return r
      const layerFiles = await readLayerFiles(project, root)
      if ('error' in layerFiles) return layerFiles
      const pages = routed ? scan(appDir) : undefined
      const found = pages?.found.length ? { notFound: !!pages.notFound } : undefined
      return {
        controllers,
        classes: [...methods].flatMap(([route, c]) => (c.kind === 'class' ? [route] : [])),
        layerFiles,
        code: appCode(controllers, methods, found, root, r.services, layerFiles, middlewareFile(root), r.defaults),
      }
    } catch (cause) {
      return { error: cause instanceof Error ? cause.message : String(cause) }
    }
  }
  const discovery = () => (discovered ??= discover())
  const generate = async (): Promise<Generated> => {
    try {
      const r = await rpcRead()
      if ('error' in r) return r
      const code = entriesCode(
        r.services.map((s) => s.contract),
        root,
      )
      return {
        client: `${code}export default serverClients(entries)\n`,
        registry: `${code}export default entries\n`,
        rpc: r.code,
        declaration: declarationOf(r.services, normalizePath(path.dirname(declarationFile))),
        empty: r.services.length === 0,
      }
    } catch (cause) {
      return {
        error: `sleekstack: reading the RPC Files crashed: ${cause instanceof Error ? (cause.stack ?? cause.message) : String(cause)}`,
      }
    }
  }
  const current = () => (generated ??= generate())
  /** Build only: each module's first importer, per environment (Rolldown fills `importers` only at the end). */
  const parents = new WeakMap<Environment, Map<string, string>>()
  const parentsOf = (env: Environment) => parents.get(env) ?? parents.set(env, new Map()).get(env)!
  const importerOf = (env: Environment, id: string): string | undefined => {
    if (env.mode !== 'dev') return parentsOf(env).get(id)
    const importer = env.moduleGraph.getModuleById(id)?.importers.values().next().value
    return importer?.id ?? importer?.url
  }
  /** `id` and its importers up to an entry. */
  const chainOf = (env: Environment, id: string) => {
    const chain = [id]
    for (let at = importerOf(env, id); at && !chain.includes(at); at = importerOf(env, at)) chain.unshift(at)
    return chain
  }
  /** Build only: the server-only modules the browser build loaded, per environment. */
  const serverOnly = new WeakMap<Environment, Set<string>>()
  const serverOnlyOf = (env: Environment) => serverOnly.get(env) ?? serverOnly.set(env, new Set()).get(env)!
  /** Why `id` may not be in `env`'s browser build, naming its import chain; none when the chain starts at a test. */
  const serverOnlyError = (env: Environment, id: string, testFile: RegExp) => {
    const chain = chainOf(env, id).map(rel)
    return testFile.test(chain[0]!)
      ? undefined
      : `sleekstack: the server-only "${rel(id)}" is in the browser build: ${chain.join(' -> ')}. Import its contract instead, or use \`import type\`.`
  }
  /** A file relative to the root; a virtual module as its id. */
  const rel = (id: string) => {
    const file = id.replace(/^\0/, '')
    return path.isAbsolute(file) ? normalizePath(path.relative(root, file)) : file
  }
  /** The one writer of the declaration: both sections, or none while either fails. */
  const writeDeclaration = (g: Generated, d: Discovered) => {
    if ('error' in g || 'error' in d) return
    const sources = [
      d.controllers.length && 'the Controllers',
      g.rpc && 'the RPC Files',
      d.layerFiles.length && 'the Layer Files',
    ]
    const dir = normalizePath(path.dirname(declarationFile))
    const text = `// Written by @sleekstack/ui-vite from ${new Intl.ListFormat('en').format(sources.filter((x): x is string => !!x))}; do not edit.
${g.declaration}${controllersDeclaration(d.controllers, d.classes, dir)}`
    // An app with no RPC Files, Controllers or Layer Files gets no file.
    if (
      !fs.existsSync(declarationFile)
        ? g.empty && d.controllers.length === 0 && d.layerFiles.length === 0
        : fs.readFileSync(declarationFile, 'utf8') === text
    )
      return
    fs.mkdirSync(path.dirname(declarationFile), { recursive: true })
    fs.writeFileSync(declarationFile, text)
  }
  let stopOverlay: (() => void) | undefined
  return {
    name: 'sleekstack:server-services',
    closeBundle() {
      stopOverlay?.()
    },
    sharedDuringBuild: true,
    // Only `PUBLIC_` variables reach the browser; an app's own `envPrefix` wins.
    // Without `entries` Vite looks for dependencies in every HTML file, each Mail preview in `data/mail` included.
    config: ({ envPrefix, optimizeDeps, build }) => ({
      ...(envPrefix === undefined && { envPrefix: PUBLIC_PREFIX }),
      ...(!optimizeDeps?.entries &&
        !(build?.rolldownOptions ?? build?.rollupOptions)?.input && { optimizeDeps: { entries: 'index.html' } }),
    }),
    configResolved(config) {
      root = config.root
      envPrefixes = [config.envPrefix ?? PUBLIC_PREFIX].flat()
      // Server code reads its settings from `process.env` (Effect's `Config`): fill it from the `.env` files of this mode,
      // never over a variable the environment already sets.
      if (config.envDir !== false)
        for (const [name, value] of Object.entries(loadEnv(config.mode, config.envDir, ''))) process.env[name] ??= value
      project = path.join(root, 'tsconfig.json')
      serverDir = normalizePath(path.resolve(root, options.serverDir ?? 'server'))
      appDir = normalizePath(path.resolve(root, options.appDir ?? 'app'))
      modulesDir = normalizePath(path.resolve(root, options.modulesDir ?? 'modules'))
      declarationFile = path.resolve(root, options.serverDeclaration ?? 'server.gen.d.ts')
      routed = config.plugins.some((p) => p.name === 'sleekstack:routes')
      generated = discovered = rpcs = undefined
    },
    watchChange() {
      if (this.environment.mode === 'build') generated = discovered = rpcs = undefined
    },
    async buildStart() {
      const d = await discovery()
      writeDeclaration(await current(), d)
      // A build need not import the discovered app, whose load is what reports the error in dev.
      if (this.environment.mode === 'build' && 'error' in d) this.error(d.error)
    },
    resolveId: {
      // Before Vite's own resolver, which would find the stand-in's file.
      order: 'pre',
      filter: { id: new RegExp(`^(${VIRTUAL}|${STAND_IN.replace(/\./g, '\\.')})$`) },
      handler: (id, importer) =>
        id !== STAND_IN ? `\0${id}` : importer && START_MODULE.test(importer) ? `\0${SERVER_APP}` : null,
    },
    async buildEnd(error) {
      const ids = serverOnly.get(this.environment)
      serverOnly.delete(this.environment)
      if (error || !ids?.size) return
      const { TEST_FILE } = await analyzer()
      for (const id of ids) {
        const message = serverOnlyError(this.environment, id, TEST_FILE)
        if (message) return this.error(message)
      }
    },
    moduleParsed(info) {
      const parents = parentsOf(this.environment)
      for (const child of [...info.importedIds, ...info.dynamicallyImportedIds])
        if (!parents.has(child)) parents.set(child, info.id)
    },
    load: {
      // Every source: the server-only list is the analyzer's, read at run time, so it cannot narrow the filter.
      filter: { id: [new RegExp(`^\0(${VIRTUAL})$`), SOURCE] },
      async handler(id) {
        if (id === `\0${SERVER_APP}`) {
          const d = await discovery()
          if ('error' in d) return this.error(d.error)
          return d.code
        }
        if (SOURCE.test(id)) {
          if (this.environment.config.consumer !== 'client') return null
          const { isServerOnly, TEST_FILE } = await analyzer()
          if (!isServerOnly(id, { appDir, modulesDir })) return null
          // A build reports at its end: an importer's `moduleParsed` may come after this load, and the chain needs it.
          if (this.environment.mode !== 'dev') return (void serverOnlyOf(this.environment).add(id), null)
          const message = serverOnlyError(this.environment, id, TEST_FILE)
          if (message) this.error(message)
          return null
        }
        const g = await current()
        if ('error' in g) return this.error(g.error)
        return id === `\0${CLIENT}` ? g.client : id === `\0${RPC}` ? g.rpc : g.registry
      },
    },
    transform: {
      // Before the TypeScript transform and the env replacement, so the source's own reads are what it sees.
      order: 'pre',
      filter: { id: SOURCE },
      async handler(code, id) {
        if (this.environment.config.consumer !== 'client' || id.includes('/node_modules/')) return null
        if (!normalizePath(id).startsWith(`${normalizePath(root)}/`)) return null
        const { TEST_FILE } = await analyzer()
        if (TEST_FILE.test(rel(id))) return null
        const read = serverEnvRead(code, envPrefixes)
        if (read)
          this.error(
            `sleekstack: ${rel(id)}:${read.line} reads ${read.name} in the browser build; only ${envPrefixes.join(', ')} variables reach the browser. Read it on the server with \`Config\`, or rename it ${envPrefixes[0]}${read.name.split('.').pop()} if it is public.`,
          )
        return null
      },
    },
    // In dev, an error the page reports opens Vite's overlay.
    transformIndexHtml: (_html, ctx) =>
      ctx.server
        ? [{ tag: 'script', attrs: { type: 'module' }, children: BROWSER_ERRORS, injectTo: 'head' }]
        : undefined,
    configureServer(server) {
      stopOverlay = devOverlay(server, root)
      server.httpServer?.once('close', stopOverlay)
      /** A Layer File may sit anywhere in the TypeScript program, outside the Vite root too. */
      const watchLayerFiles = (d: Discovered) => {
        if (!('error' in d)) server.watcher.add(d.layerFiles.map((f) => path.dirname(f)))
      }
      // ponytail: re-reads the RPC Files (a whole TypeScript program) per source change; key the rerun on their
      // import graph if large projects stall.
      const changed = async (file: string) => {
        if (!SOURCE.test(file) || file.endsWith('.d.ts') || file.includes('/node_modules/')) return
        const before = await Promise.all([current(), discovery()])
        // Both results carry every RPC File change: the Tags' names are in the client, their chains in the app.
        generated = discovered = rpcs = undefined
        const after = await Promise.all([current(), discovery()])
        writeDeclaration(...after)
        watchLayerFiles(after[1])
        const same = (i: 0 | 1) => JSON.stringify(before[i]) === JSON.stringify(after[i])
        // An edit leaves the discovery as it was, yet the app must load the edited Controller, RPC File, reserved file
        // or Layer File (anywhere but a test, as the analyzer reads them).
        const { TEST_FILE } = await analyzer()
        const discoveryFile =
          (file.startsWith(`${serverDir}/`) && (RPC_FILE.test(file) || path.posix.basename(file) === DEFAULTS)) ||
          (file.startsWith(`${appDir}/`) && (CONTROLLER.test(file) || RESERVED.has(path.posix.basename(file)))) ||
          (LAYER_FILE.test(file) && !TEST_FILE.test(path.relative(root, file)))
        const ids = [...(same(0) ? [] : MODULES), ...(same(1) && !discoveryFile ? [] : [SERVER_APP])]
        if (ids.length === 0) return
        for (const env of Object.values(server.environments))
          for (const id of ids) {
            const mod = env.moduleGraph.getModuleById(`\0${id}`)
            if (mod) env.moduleGraph.invalidateModule(mod)
          }
        server.ws.send({ type: 'full-reload' })
      }
      const on = (file: string) => void changed(normalizePath(file))
      // A server or app directory outside the Vite root is not watched by default.
      server.watcher.add([serverDir, appDir])
      void discovery().then(watchLayerFiles)
      server.watcher.on('add', on).on('change', on).on('unlink', on)
    },
  }
}
