/**
 * packages/analyze/src/rpc.ts
 *
 * The RPC pass: every `*.rpc.ts` file under the server directory as one Server Service of its exported functions,
 * read through the shared signature reader. Their Tag names share one namespace with Layer File outputs
 * (`RpcNameCollision`).
 */

import * as path from 'node:path'
import ts from 'typescript'
import { analyzeError } from './errorCodes.js'
import { programOf, TEST_FILE } from './extract.js'
import { readLayerFiles } from './layerFiles.js'
import type { AnalyzeCode, AnalyzeError, Location } from './model.js'
import {
  appDirsOf,
  contextKey,
  locationOf,
  membersOf,
  programSourcesOf,
  readSignature,
  sourcesOf,
} from './serverServices.js'
import { genOf, type MethodSchema, NotSerializable, ServerOnlyReference, Unreadable } from './typeSchema.js'

const RPC_FILE = /\.rpc\.ts$/
const OPTIONS: ReadonlySet<string> = new Set(['wrap', 'options'])
const NAME = /^[A-Za-z][A-Za-z0-9]*$/
const CLIENT = 'virtual:sleek/rpc'

export interface RpcMethod {
  readonly name: string
  readonly location: Location
  /** The parameter's type; undefined for a method without one. */
  readonly input: ts.Type | undefined
  /** `A`, `E` and `R` of the method's `Effect.Effect<A, E, R>`. */
  readonly success: ts.Type
  readonly error: ts.Type
  readonly requires: ts.Type
  /** The input as the wire carries it (a printed `number` is a plain number), the success and the tagged errors. */
  readonly schema: MethodSchema
}

export interface RpcServiceDecl {
  /** The Tag name, also the wire id prefix `<name>.<method>`. */
  readonly name: string
  /** The RPC File, relative to the tsconfig directory. */
  readonly file: string
  readonly location: Location
  /** By name. */
  readonly methods: readonly RpcMethod[]
}

export interface RpcReport {
  /** By name. */
  readonly services: readonly RpcServiceDecl[]
  readonly errors: readonly AnalyzeError[]
  /** The checker the method types belong to. */
  readonly checker: ts.TypeChecker
}

/** The Tag name of an RPC File: its basename without `.rpc.ts`, words split at `-`, `_` and `.`, each capitalised. */
const derivedName = (file: string) =>
  path
    .basename(file)
    .replace(RPC_FILE, '')
    .split(/[-_.]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('')

/**
 * `serverDir` (default `server`), `appDir` (default `app`) and `modulesDir` (default `modules`) are relative to the
 * tsconfig directory. The server directory holds only RPC Files: any other file in it is a `ServerFileShape`.
 */
export function analyzeRpc(opts: {
  readonly project: string
  readonly serverDir?: string
  readonly appDir?: string
  readonly modulesDir?: string
}): RpcReport {
  const { root, program, checker } = programOf(opts.project)
  const serverDir = path.resolve(root, opts.serverDir ?? 'server')
  const appDirs = appDirsOf(root, opts)
  const sources = sourcesOf(program, root)
  const errors: AnalyzeError[] = []
  const report = (code: AnalyzeCode, n: ts.Node, message: string) =>
    errors.push(analyzeError(code, message, locationOf(root, n)))
  const rel = (sf: ts.SourceFile) => path.relative(root, sf.fileName)
  const resolve = (s: ts.Symbol) => (s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s)
  const exportsOf = (sf: ts.SourceFile) => {
    const module = checker.getSymbolAtLocation(sf)
    return module ? checker.getExportsOfModule(module) : []
  }
  const keyOf = (t: ts.Type) => contextKey(t, checker)
  const isResponse = (t: ts.Type) =>
    t.getSymbol()?.getName() === 'Response' &&
    !!t.getSymbol()?.declarations?.some((d) => program.isSourceFileDefaultLibrary(d.getSourceFile()))

  /** `sig` read for the RPC face; `label` names the method in each message, reported where the signature is wrong. */
  const readMethod = (label: string, sig: ts.SignatureDeclaration) => {
    const shape = (n: ts.Node, why: string) => void report('RpcMethodShape', n, `${label} ${why}`)
    const gen = sig.type && genOf(sig.type, checker)
    const ret = sig.type && checker.getTypeFromTypeNode(sig.type)
    const [success] = gen
      ? (gen.typeArguments ?? []).map((a) => checker.getTypeFromTypeNode(a))
      : ret && (ret as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference
        ? checker.getTypeArguments(ret as ts.TypeReference)
        : []
    if (success && isResponse(success)) return shape(sig.type!, 'returns a Response; an RPC method returns its value')
    const read = readSignature({ program, checker, root, ...appDirs }, sig, { returns: 'inferred' })
    if (read instanceof ServerOnlyReference)
      return void report(
        'ServerFileInClientGraph',
        read.at,
        `${label} ${read.why}: the generated client imports it, ${CLIENT} -> ${read.file}`,
      )
    if (read instanceof Unreadable) return shape(read.at, read.why)
    if (read instanceof NotSerializable)
      return void report(
        'ServerServiceTypeNotSerializable',
        sig,
        `${label}: ${read.path} has type "${read.text}", which is not serializable (${read.why})`,
      )
    return read
  }

  /** The signature of an RPC File export as written, or why its form is not supported. */
  const rpcSignatureOf = (decl: ts.Declaration | undefined): ts.SignatureDeclaration | string => {
    const form = 'is not a function declaration or an arrow or function expression assigned to an exported const'
    const init =
      decl &&
      ts.isVariableDeclaration(decl) &&
      ts.isVariableDeclarationList(decl.parent) &&
      decl.parent.flags & ts.NodeFlags.Const
        ? decl.initializer
        : undefined
    const sig =
      decl && ts.isFunctionDeclaration(decl)
        ? decl
        : init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))
          ? init
          : undefined
    if (!sig) return form
    if (sig.typeParameters) return 'is generic; write out its types'
    if (ts.getCombinedModifierFlags(sig) & ts.ModifierFlags.Async) return 'is async; return an `Effect.Effect<A, E, R>`'
    const param = sig.parameters[0]
    if (param?.dotDotDotToken) return 'takes a rest parameter; take one parameter'
    if (param && !param.type) return 'has a parameter without a written type'
    return sig
  }

  const services: Array<RpcServiceDecl & { readonly at: ts.Node }> = []
  const byName = (a: { readonly name: string }, b: { readonly name: string }) => (a.name < b.name ? -1 : 1)

  const inServerDir = (sf: ts.SourceFile) => {
    const under = path.relative(serverDir, sf.fileName)
    return !path.isAbsolute(under) && under.split(/[\\/]/)[0] !== '..'
  }
  // The server directory's own `_defaults.ts` holds the `wrap` around every RPC File's methods.
  const isDefaults = (sf: ts.SourceFile) => /^_defaults\.[cm]?tsx?$/.test(path.relative(serverDir, sf.fileName))
  for (const sf of sources.filter(
    (s) => inServerDir(s) && !RPC_FILE.test(s.fileName) && !isDefaults(s) && !TEST_FILE.test(rel(s)),
  ))
    report(
      'ServerFileShape',
      sf,
      `"${rel(sf)}" is in the server directory, which holds only RPC Files (*.rpc.ts) and its _defaults.ts; move it into a module's services/ folder`,
    )

  for (const sf of sources.filter((s) => RPC_FILE.test(s.fileName))) {
    if (!inServerDir(sf)) continue
    const exported = exportsOf(sf).filter((e) => resolve(e).flags & ts.SymbolFlags.Value)
    const name = derivedName(sf.fileName)
    const at: ts.Node = sf
    if (!NAME.test(name)) {
      report(
        'ServerFileShape',
        at,
        `RPC File "${rel(sf)}" names its service "${name}", which is not of the form [A-Za-z][A-Za-z0-9]*`,
      )
      continue
    }
    const methods: RpcMethod[] = []
    for (const e of exported) {
      const value = resolve(e)
      // Options are read by the runtime; a non-function export is not a method.
      if (OPTIONS.has(e.name) || !checker.getTypeOfSymbol(value).getCallSignatures().length) continue
      const label = `RPC method "${name}.${e.name}"`
      const decl = value.valueDeclaration
      const sig = rpcSignatureOf(decl)
      if (typeof sig === 'string') {
        report('RpcMethodShape', decl ?? e.declarations?.[0] ?? sf, `${label} ${sig}`)
        continue
      }
      const read = readMethod(label, sig)
      if (read) methods.push({ name: e.name, location: locationOf(root, sig), ...read })
    }
    services.push({ name, file: rel(sf), location: locationOf(root, at), at, methods: methods.sort(byName) })
  }

  // A generated Layer is provided by the composed Layer, not part of it: no generated method requires another.
  const generated = new Set(services.map((s) => s.name))
  const out = services.map((s) => ({
    ...s,
    methods: s.methods.filter((m) => {
      const tag = membersOf(m.requires)
        .map(keyOf)
        .find((k) => generated.has(k))
      if (!tag) return true
      errors.push(
        analyzeError(
          'RpcMethodShape',
          `RPC method "${s.name}.${m.name}" requires the generated "${tag}"; a generated service cannot require another`,
          m.location,
        ),
      )
      return false
    }),
  }))

  checkNamespace()
  return {
    services: out.sort(byName).map(({ at: _, ...s }) => s),
    errors,
    checker,
  }

  /** One Context key per name across RPC Files and Layer Files, each collision reported once naming both. */
  function checkNamespace() {
    type Named = { readonly name: string; readonly source: string; readonly at: Location; readonly kind: string }
    const named: Named[] = []
    for (const f of readLayerFiles(programSourcesOf(program, root), checker))
      if ('provides' in f)
        for (const t of f.provides) {
          named.push({ name: keyOf(t), source: `Layer File "${rel(f.sf)}"`, at: locationOf(root, f.at), kind: 'layer' })
        }
    for (const s of services) named.push({ name: s.name, source: `RPC File "${s.file}"`, at: s.location, kind: 'rpc' })
    // Two Layer Files on one Tag are LayerFileConflict.
    const own = new Set(['layer'])
    const first = new Map<string, Named>()
    for (const n of named) {
      const other = first.get(n.name)
      if (!other) first.set(n.name, n)
      else if (!(other.kind === n.kind && own.has(n.kind)))
        errors.push(
          analyzeError('RpcNameCollision', `Tag name "${n.name}" is used by ${other.source} and ${n.source}`, n.at),
        )
    }
  }
}
