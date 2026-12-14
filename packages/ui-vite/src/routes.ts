import * as fs from 'node:fs'
import * as path from 'node:path'
import ts from 'typescript'
import { normalizePath, type Plugin } from 'vite'

/** Where the app directory is. */
export interface RoutesOptions {
  /** The app directory (pages, layouts and Controllers, as in Next.js), relative to the Vite root. Default `app`. */
  readonly appDir?: string
}

/** The module apps import the route table and pages from. */
const ROUTES_MODULE = 'virtual:sleekstack/routes'
const RESOLVED = `\0${ROUTES_MODULE}`
const ROUTE_FILE = /\.[jt]sx?$/
const STATIC = /^[\w.~-]+$/
const PARAM = /^\[(\w+)\]$/
const SPLAT = /^\[\.\.\.(\w+)\]$/
const OPTIONAL_SPLAT = /^\[\[\.\.\.(\w+)\]\]$/
/** An intercepting folder's marker: `(.)` this level, `(..)` one level up, `(...)` the root. */
const INTERCEPT = /^\((\.{1,3})\)(.+)$/
const GROUP = /^\([\w.~-]+\)$/

/** A file that wraps the pages in its folder and below; a layout with its folder's slots (name, `default` file). */
type Wrap = readonly ['layout' | 'error' | 'loading', string, ReadonlyArray<Slot>?]

interface Candidate {
  readonly path: string
  readonly file: string
}

type Slot = [name: string, fallback: string | undefined, owner: string, candidates: Candidate[]]

/** An intercepting page in a slot folder: the path it takes over, under which route names, and in which slot. */
interface Intercept {
  readonly file: string
  readonly path: string
  readonly under: string
  readonly owner: string
  readonly slot: string
}

/**
 * A page: its `page` file, its route name (its folder from the app directory), path string, layouts (outer first),
 * and every wrapping file, outer first: the root `global-error`, then per folder its layout, loading and error.
 */
interface Route {
  readonly file: string
  readonly name: string
  readonly path: string
  readonly layouts: readonly string[]
  readonly wraps: readonly Wrap[]
}

/** The wrapping files by kind, each by its folder (`''` at the root). */
type Wrappers = Readonly<Record<Wrap[0], ReadonlyMap<string, string>>>

/** One folder as a path segment: a name, `:param`, `*splat`, `*splat?`, or nothing for a `(group)`. */
const toSegment = (file: string, segment: string): string => {
  const [, param] = PARAM.exec(segment) ?? []
  if (param) return `:${param}`
  const [, splat] = SPLAT.exec(segment) ?? []
  if (splat) return `*${splat}`
  const [, optional] = OPTIONAL_SPLAT.exec(segment) ?? []
  if (optional) return `*${optional}?`
  if (GROUP.test(segment)) return ''
  if (STATIC.test(segment)) return segment
  throw new Error(
    `sleekstack: invalid page ${file}: folder "${segment}" is neither a name, a [param], a [...splat], a [[...splat]] nor a (group)`,
  )
}

/**
 * The page of `file`, a `page` file under `dir`: `users/[id]/page.tsx` is `/users/:id` named `/users/[id]`,
 * `[...rest]` is `*rest` and a `(group)` folder adds no segment. Throws naming the file when invalid.
 */
const toRoute = (
  dir: string,
  file: string,
  by: Wrappers,
  globalError: string | undefined,
  slots: ReadonlyMap<string, ReadonlyArray<Slot>>,
): Route => {
  const folders = path.posix
    .dirname(path.posix.relative(dir, file))
    .split('/')
    .filter((s) => s !== '.')
  const parts = folders.map((s) => toSegment(file, s)).filter((s) => s !== '')
  if (parts.slice(0, -1).some((s) => s.startsWith('*')))
    throw new Error(`sleekstack: invalid page ${file}: a [...splat] folder must be the last one`)
  const dirs = ['', ...folders.map((_, i) => folders.slice(0, i + 1).join('/'))]
  // The error inside the loading: a Pending's content fails in its own fiber, past any boundary around the Pending.
  const kinds = ['layout', 'loading', 'error'] as const
  const wraps: Wrap[] = [
    ...(globalError ? [['error', globalError] as const] : []),
    ...dirs.flatMap((d) =>
      kinds.flatMap((k): Wrap[] =>
        by[k].has(d) ? [k === 'layout' ? [k, by[k].get(d)!, slots.get(d)] : [k, by[k].get(d)!]] : [],
      ),
    ),
  ]
  const layouts = dirs.flatMap((d) => by.layout.get(d) ?? [])
  return { file, name: `/${folders.join('/')}`, path: `/${parts.join('/')}`, layouts, wraps }
}

/** Ranks a path segment at one position: static, then `:param`, then `:param?`, then `*splat`. */
const rank = (segment: string) =>
  segment.startsWith('*') ? '\uffff' : segment.endsWith('?') ? '\ufffe' : segment.startsWith(':') ? '\ufffd' : segment

/** A path's match-order key; param names are ignored, so it is also the collision key. */
export const sortKey = (p: string) => p.split('/').map(rank).join('/')

/** Orders two paths for matching, as the page routes and the Controllers are ordered. */
export const matchOrder = (a: string, b: string) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0)

/**
 * Whether `file` has a runtime default export (`export default`, or `default` in an `export { }` list); a type-only
 * one (`export default interface`, `export type { X as default }`) is erased, so it does not count.
 */
const hasDefault = (file: string, candidate = false) => {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest)
  if (candidate) {
    for (const s of source.statements) {
      if (ts.isExportDeclaration(s)) {
        if (s.isTypeOnly) continue
        if (!s.exportClause || !ts.isNamedExports(s.exportClause))
          throw new Error(`sleekstack: ${file}: unsupported Slot re-export`)
        for (const e of s.exportClause.elements)
          if (!e.isTypeOnly && e.name.text !== 'default')
            throw new Error(`sleekstack: ${file}: unsupported Slot export ${e.name.text}`)
      } else if (!ts.isTypeAliasDeclaration(s) && !ts.isInterfaceDeclaration(s) && ts.canHaveModifiers(s)) {
        const modifiers = ts.getModifiers(s)
        if (
          modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
          !modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
        )
          throw new Error(`sleekstack: ${file}: unsupported Slot export ${s.getText(source)}`)
      }
    }
  }
  return source.statements.some(
    (s) =>
      ts.isExportAssignment(s) ||
      (!ts.isInterfaceDeclaration(s) &&
        ts.canHaveModifiers(s) &&
        ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) ||
      (ts.isExportDeclaration(s) &&
        !s.isTypeOnly &&
        s.exportClause !== undefined &&
        ts.isNamedExports(s.exportClause) &&
        s.exportClause.elements.some((e) => !e.isTypeOnly && e.name.text === 'default')),
  )
}

/** Throws naming `file` when it has no default export, the page, layout or not-found component. */
const needDefault = (file: string) => {
  if (!hasDefault(file)) throw new Error(`sleekstack: ${file} has no default export`)
}

/** What the app directory gives: its pages, in match order, and its root `not-found` file, if any. */
interface Scanned {
  readonly found: readonly Route[]
  readonly notFound: string | undefined
  readonly intercepts: readonly Intercept[]
  readonly slots: readonly Slot[]
}

/** The URL path segments of the folders `folders` (groups give none). */
const urlParts = (file: string, folders: readonly string[]) =>
  folders.map((s) => toSegment(file, s)).filter((s) => s !== '')

/**
 * Group ordinary Pages by layout and Slot. Only marker folders contribute browser intercepts.
 */
const scanSlots = (dir: string, files: readonly string[], layouts: ReadonlyMap<string, string>) => {
  const slots = new Map<string, Slot[]>()
  const intercepts: Intercept[] = []
  for (const f of files) {
    const parts = f.split('/')
    const at = parts.findIndex((s) => s.startsWith('@'))
    if (at < 0) continue
    const owner = parts.slice(0, at).join('/')
    const name = parts[at]!.slice(1)
    const abs = normalizePath(path.join(dir, f))
    if (!layouts.has(owner)) throw new Error(`sleekstack: ${abs}: a @${name} slot needs a layout file beside it`)
    const list = slots.get(owner) ?? slots.set(owner, []).get(owner)!
    const slot =
      list.find(([n]) => n === name) ??
      (list.push([name, undefined, path.posix.relative(dir, layouts.get(owner)!), []]), list[list.length - 1]!)
    const rest = parts.slice(at + 1)
    const base = path.posix.basename(f).replace(ROUTE_FILE, '')
    if (rest.length === 1 && base === 'default') {
      if (slot[1]) throw new Error(`sleekstack: ${slot[1]} and ${abs} are both a Slot default`)
      slot[1] = abs
    } else if (base === 'page' && INTERCEPT.test(rest[0] ?? '')) {
      const [, dots, first] = INTERCEPT.exec(rest[0]!)!
      const from = urlParts(abs, parts.slice(0, at))
      const up = dots === '.' ? from : dots === '..' ? from.slice(0, -1) : []
      const tail = urlParts(abs, [first!, ...rest.slice(1, -1)])
      intercepts.push({
        file: abs,
        path: `/${[...up, ...tail].join('/')}`,
        under: `/${owner}`,
        owner: slot[2],
        slot: name,
      })
    } else if (base === 'page') {
      const segments = urlParts(abs, [...parts.slice(0, at), ...rest.slice(0, -1)])
      if (segments.slice(0, -1).some((s) => s.startsWith('*')))
        throw new Error(`sleekstack: ${abs}: a splat must be last`)
      const pattern = `/${segments.join('/')}`
      const other = slot[3].find((c) => sortKey(c.path) === sortKey(pattern))
      if (other) throw new Error(`sleekstack: ${other.file} and ${abs} both give path ${pattern}`)
      if (!hasDefault(abs, true)) throw new Error(`sleekstack: ${abs} has no default export`)
      slot[3].push({ path: pattern, file: abs })
    } else throw new Error(`sleekstack: ${abs}: a Slot holds only a default file and Pages`)
  }
  for (const list of slots.values()) for (const slot of list) slot[3].sort((a, b) => matchOrder(a.path, b.path))
  return { slots, intercepts: intercepts.sort((a, b) => matchOrder(a.path, b.path)) }
}

/**
 * The pages under the app directory `dir`, as in a Next.js app directory: a folder with a `page` file is a route, a
 * `layout` file wraps the pages in its folder and below, a `loading` file is their fallback while they suspend, an
 * `error` file renders in their place when they fail, the root `global-error` file catches the root layout too, and
 * the root `not-found` file is the 404 page. Any other file is colocated, and a `_` folder is private: neither is a
 * route. Throws naming the files when a folder has two files of one kind, two pages give one path, a `not-found` or
 * `global-error` is not at the root, or one has no default export.
 */
export const scan = (dir: string): Scanned => {
  const all = (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }) : [])
    .map((f) => normalizePath(f))
    .filter((f) => ROUTE_FILE.test(f) && !f.endsWith('.d.ts') && !f.split('/').some((s) => s.startsWith('_')))
  // Slot folders hold no routes of their own.
  const files = all.filter((f) => !f.split('/').some((s) => s.startsWith('@')))
  /** The files named `name` by their folder (`''` at the root), absolute. */
  const named = (name: string) => {
    const byFolder = new Map<string, string>()
    for (const f of files.filter((f) => path.posix.basename(f).replace(ROUTE_FILE, '') === name)) {
      const at = path.posix.dirname(f) === '.' ? '' : path.posix.dirname(f)
      const other = byFolder.get(at)
      const abs = normalizePath(path.join(dir, f))
      if (other) throw new Error(`sleekstack: ${other} and ${abs} are both a ${name} of one folder`)
      byFolder.set(at, abs)
    }
    return byFolder
  }
  const by: Wrappers = { layout: named('layout'), error: named('error'), loading: named('loading') }
  const rootOnly = (name: string) => {
    const all = named(name)
    const nested = [...all].find(([at]) => at !== '')
    if (nested) throw new Error(`sleekstack: ${nested[1]}: a ${name} file belongs at the app directory's root`)
    return all.get('')
  }
  const notFound = rootOnly('not-found')
  const globalError = rootOnly('global-error')
  const { slots, intercepts } = scanSlots(dir, all, by.layout)
  const found = [...named('page').values()]
    .map((f) => toRoute(dir, f, by, globalError, slots))
    .sort((a, b) => matchOrder(a.path, b.path))
  const byPath = new Map<string, string>()
  for (const r of found) {
    const other = byPath.get(sortKey(r.path))
    if (other) throw new Error(`sleekstack: pages ${other} and ${r.file} both give path ${r.path}`)
    byPath.set(sortKey(r.path), r.file)
  }
  const wrappers = Object.values(by).flatMap((m) => [...m.values()])
  for (const f of [
    ...found.map((r) => r.file),
    ...wrappers,
    ...(notFound ? [notFound] : []),
    ...(globalError ? [globalError] : []),
    ...intercepts.map((i) => i.file),
    ...[...slots.values()].flat().flatMap(([, d]) => d ?? []),
  ])
    needDefault(f)
  return { found, notFound, intercepts, slots: [...slots.values()].flat() }
}

/** A route file's exports, beside its default component, that are the rest of its `Page`. */
const PAGE_EXPORTS = ['loaders', 'fallback', 'revalidate', 'staticParams']

/**
 * The module's code: each page renders its file's default export inside its layouts (outer first) and carries the
 * file's `PAGE_EXPORTS` it has (no `undefined` keys), its `loaders` led by its layouts' loaders, each loader once.
 * A page under a `loading` file gets its own loaders as `deferred`, so the server streams it. Each layout's and the
 * page's `metadata` export renders as a `MetadataHead`: the layouts' outside every wrapper, the page's beside it. Computed keys keep every
 * route name an own property. `notFound` gets no layout: the router runs no loaders for it,
 * so a layout's loaders would never have run.
 * When `lazy` (the client), a page is only `{ load }`, importing its file and layouts on first use, so each route is
 * its own chunk; otherwise (SSR) every file is imported up front.
 */
const moduleCode = ({ found, notFound, intercepts }: Scanned, lazy: boolean): string => {
  const key = (r: Route) => `[${JSON.stringify(r.name)}]`
  const wrappers = [...new Set(found.flatMap((r) => r.wraps.map(([, f]) => f)))]
  const slotFilesOf = (r: Route) =>
    r.wraps.flatMap(([, , slots]) =>
      (slots ?? []).flatMap(([, fallback, , candidates]) => [
        ...(fallback ? [fallback] : []),
        ...candidates.map((c) => c.file),
      ]),
    )
  const slotFiles = [...new Set(found.flatMap(slotFilesOf))]
  const slotId = (file: string) => `d${slotFiles.indexOf(file)}`
  const slotted = found.some((r) => r.wraps.some(([, , s]) => s?.length))
  const has = (kind: Wrap[0]) => found.some((r) => r.wraps.some(([k]) => k === kind))
  const imports = [
    ...(has('loading') ? [`import { Pending } from '@sleekstack/ui'\n`] : []),
    ...(has('error') ? [`import { ErrorBoundary } from '@sleekstack/router'\n`] : []),
    ...(slotted ? [`import { Slot } from '@sleekstack/router'\n`] : []),
    ...(lazy
      ? []
      : [
          ...slotFiles.map((f) => `import * as ${slotId(f)} from ${JSON.stringify(f)}\n`),
          ...found.map((r, i) => `import * as p${i} from ${JSON.stringify(r.file)}\n`),
          ...wrappers.map((f, i) => `import * as w${i} from ${JSON.stringify(f)}\n`),
        ]),
  ].join('')
  const table = found.map((r) => `${key(r)}: ${JSON.stringify(r.path)}`).join(', ')
  const kinds = (r: Route) => JSON.stringify(r.wraps.map(([k]) => k))
  const params = (r: Route) =>
    JSON.stringify(
      r.wraps.map(([, file]) =>
        path.posix
          .dirname(file)
          .split('/')
          .flatMap((part) => {
            const name = /^\[+((?:\.\.\.)?[^\]]+)\]+$/.exec(part)?.[1]
            return name ? [name.replace(/^\.\.\./, '')] : []
          }),
      ),
    )
  const slotCode = ([name, fallback, owner, candidates]: Slot) => {
    const entries = candidates.map((c) => `{ path: ${JSON.stringify(c.path)}, component: ${slotId(c.file)}.default }`)
    return `[${JSON.stringify(name)}, ${fallback ? slotId(fallback) : 'undefined'}, ${JSON.stringify(owner)}, [${entries.join(', ')}]]`
  }
  const slots = (r: Route) =>
    `[${r.wraps.map(([, , s]) => (s?.length ? `[${s.map(slotCode).join(', ')}]` : 'undefined')).join(', ')}]`
  const chain = (r: Route) => r.wraps.map(([, f]) => `w${wrappers.indexOf(f)}`).join(', ')
  const dynamic = (f: string) => `import(${JSON.stringify(f)})`
  const lazyPage = (r: Route) => {
    const files = slotFilesOf(r)
    const imports = [r.file, ...files, ...r.wraps.map(([, f]) => f)].map(dynamic).join(', ')
    const bindings = ['m', ...files.map(slotId), '...ws'].join(', ')
    return `${key(r)}: { load: () => Promise.all([${imports}]).then(([${bindings}]) => page(m, ${kinds(r)}, ws, ${slots(r)}, ${params(r)})) }`
  }
  const pages = found
    .map((r, i) =>
      lazy ? lazyPage(r) : `${key(r)}: page(p${i}, ${kinds(r)}, [${chain(r)}], ${slots(r)}, ${params(r)})`,
    )
    .join(', ')
  // An intercepting page has no wrappers of its own: it renders in the slot of the page it keeps.
  const interceptList = intercepts
    .map(
      (x) =>
        `{ path: ${JSON.stringify(x.path)}, under: ${JSON.stringify(x.under)}, owner: ${JSON.stringify(x.owner)}, slot: ${JSON.stringify(x.slot)}, page: { load: () => ${dynamic(x.file)}.then((m) => page(m, [], [], [])) } }`,
    )
    .join(', ')
  return `import { Fragment, jsx } from '@sleekstack/ui/jsx-runtime'
import { MetadataHead } from '@sleekstack/router'
${imports}${notFound ? `import NotFound from ${JSON.stringify(notFound)}\n` : ''}const wrap = {
  layout: (w, children, slots) =>
    jsx(w.default, { children, ...Object.fromEntries((slots ?? []).map(([name, d, owner, candidates]) => [name, jsx(Slot, { name, owner, candidates, fallback: d?.default })])) }),
  error: (w, children) => jsx(ErrorBoundary, { fallback: w.default, children }),
  loading: (w, children) => jsx(Pending, { stream: true, fallback: jsx(w.default, {}), children }),
}
const page = (m, kinds, ws, slots, params) => {
  const layouts = ws.filter((_, i) => kinds[i] === 'layout')
  // The layouts' metadata, outer first, outside every wrapper; the page's beside it, inside them: its tags win.
  const heads = (xs, inner) =>
    xs.some((x) => 'metadata' in x)
      ? jsx(Fragment, { children: [...xs.flatMap((x) => ('metadata' in x ? [jsx(MetadataHead, { metadata: x.metadata })] : [])), inner] })
      : inner
  const leaf = () => heads([m], jsx(m.default, {}))
  const p = { render: () => heads(layouts, ws.reduceRight((child, w, i) => wrap[kinds[i]](w, child, slots[i]), leaf())) }
  if (${has('loading')} && ws.length) p.chain = {
    leaf,
    wraps: ws.map((w, i) => ({
      kind: kinds[i], id: w, params: params[i], slots: slots[i],
      loaders: kinds[i] === 'layout' ? w.loaders : undefined,
      fallback: kinds[i] === 'loading' ? () => jsx(w.default, {}) : undefined,
      wrap: (child) => {
        const node = wrap[kinds[i]](w, child, slots[i])
        return kinds[i] === 'layout' ? heads([w], node) : node
      },
    })),
  }
  for (const k of ${JSON.stringify(PAGE_EXPORTS)}) if (k in m) p[k] = m[k]
  if (layouts.some((l) => 'loaders' in l)) p.loaders = [...new Set([...layouts, m].flatMap((x) => x.loaders ?? []))]
  if (kinds.includes('loading') && m.loaders) p.deferred = m.loaders
  return p
}
export const table = { ${table} }
export const pages = { ${pages} }
export const intercepts = [${interceptList}]
${notFound ? 'export const notFound = () => jsx(NotFound, {})\n' : ''}`
}

/**
 * The module's types: literal paths, so `Params` reads them as from a hand-written table, and each page typed from its
 * route module (`PAGE_EXPORTS` it has, and a JSX `render`) and its layout modules (outer first, their `loaders` joining
 * the page's), so `router()` infers its requirements as for a literal.
 */
const declaration = (dir: string, { found, notFound, slots }: Scanned): string => {
  const entries = (value: (r: Route) => string) =>
    found.map((r) => `\n    readonly ${JSON.stringify(r.name)}: ${value(r)}`).join('')
  const module = (file: string) => `typeof import(${JSON.stringify(`./${path.posix.relative(dir, file)}`)})`
  const page = (r: Route) =>
    r.layouts.length ? `Page<${module(r.file)}, [${r.layouts.map(module).join(', ')}]>` : `Page<${module(r.file)}>`
  const inventory = slots.flatMap(([name, , owner, candidates]) =>
    candidates.map(
      (c) => `[${JSON.stringify(owner)}, ${JSON.stringify(name)}, ${JSON.stringify(c.path)}, ${module(c.file)}]`,
    ),
  )
  const keys = PAGE_EXPORTS.map((k) => JSON.stringify(k)).join(' | ')
  return `// Written by @sleekstack/ui-vite from the pages in this directory; do not edit.
declare module '${ROUTES_MODULE}' {
  export type SlotPages = [${inventory.join(', ')}]
  type Render = () => import('@sleekstack/ui/jsx-runtime').JSX.Element
  type LoadersOf<M> = M extends { readonly loaders: ReadonlyArray<infer L> } ? L : never
  type WithLayouts<M, L extends readonly unknown[]> = [L[number]] extends [never]
    ? M
    : [LoadersOf<M | L[number]>] extends [never]
      ? M
      : Omit<M, "loaders"> & { readonly loaders: ReadonlyArray<LoadersOf<M | L[number]>> }
  type Page<M, L extends readonly unknown[] = []> = { readonly render: Render; readonly load?: () => Promise<unknown> } & Pick<
    WithLayouts<M, L>,
    Extract<keyof WithLayouts<M, L>, ${keys}>
  >
  export const table: {${entries((r) => JSON.stringify(r.path))}
  }
  export const pages: {${entries(page)}
  }
  /** The intercepting pages in slot folders, for \`router({ intercepts })\`. */
  export const intercepts: ReadonlyArray<import('@sleekstack/router').Intercept>
${notFound ? `  export const notFound: Page<${module(notFound)}>["render"]\n` : ''}}
`
}

/** Where the module's types are written: inside the app directory, so the app's tsconfig already includes it. */
const DECLARATION = 'routes.gen.d.ts'

/** Writes the declaration when it changed; an invalid page leaves it as it was (the module load reports it). */
const writeDeclaration = (dir: string) => {
  if (!fs.existsSync(dir)) return
  let scanned: Scanned
  try {
    scanned = scan(dir)
  } catch {
    return
  }
  const file = path.join(dir, DECLARATION)
  const text = declaration(dir, scanned)
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text)
}

/**
 * Serves `virtual:sleekstack/routes` from the app directory (`scan`): `table`, a `@sleekstack/router` route table
 * (params stay in the path strings); `pages`, a `Page` per route name rendering its `page` file's default export inside
 * its layouts, with the file's `loaders` and `fallback` exports (in the client, only a `load` giving that page, so each
 * route is its own chunk; the types describe the loaded page); and `notFound`, rendering the root `not-found` file's
 * default export, only when there is one. Its types are kept in `routes.gen.d.ts` inside the app directory. In dev,
 * adding or removing a file rebuilds the module and its types and reloads the page.
 */
export const routes = (options: RoutesOptions = {}): Plugin => {
  let dir = ''
  return {
    name: 'sleekstack:routes',
    configResolved(config) {
      dir = normalizePath(path.resolve(config.root, options.appDir ?? 'app'))
    },
    buildStart() {
      writeDeclaration(dir)
    },
    resolveId: {
      filter: { id: new RegExp(`^${ROUTES_MODULE}$`) },
      handler: () => RESOLVED,
    },
    load: {
      filter: { id: new RegExp(`^\0${ROUTES_MODULE}$`) },
      handler() {
        try {
          return moduleCode(scan(dir), this.environment.config.consumer === 'client')
        } catch (e) {
          this.error((e as Error).message)
        }
      },
    },
    configureServer(server) {
      const changed = (file: string) => {
        const f = normalizePath(file)
        if (!f.startsWith(`${dir}/`) || !ROUTE_FILE.test(f) || f.endsWith('.d.ts')) return
        writeDeclaration(dir)
        for (const env of Object.values(server.environments)) {
          const mod = env.moduleGraph.getModuleById(RESOLVED)
          if (mod) env.moduleGraph.invalidateModule(mod)
        }
        server.ws.send({ type: 'full-reload' })
      }
      // An app directory outside the Vite root is not watched by default.
      server.watcher.add(dir)
      server.watcher
        .on('add', changed)
        .on('unlink', changed)
        .on('change', (file) => {
          if (normalizePath(file).startsWith(`${dir}/`) && normalizePath(file).includes('/@')) changed(file)
        })
    },
  }
}
