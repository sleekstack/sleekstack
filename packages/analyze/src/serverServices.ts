/**
 * packages/analyze/src/serverServices.ts
 *
 * The signature reader the Controller and RPC passes share, the server-only files (`SERVER_ONLY`), and the pass
 * reporting each server-only file reachable from a browser entry (`ServerFileInClientGraph`).
 */

import * as path from 'node:path'
import ts from 'typescript'
import { analyzeError } from './errorCodes'
import { libId, programOf, TEST_FILE } from './extract'
import type { AnalyzeError, Location } from './model'
import { genOf, type MethodSchema, methodSchema, NotSerializable, type TypeSchema, Unreadable } from './typeSchema'

const EFFECT = 'effect/Effect#Effect'
const LAYER = 'effect/Layer#Layer'
/** A module importing one of these is a browser entry. */
const CLIENT_MODULES: ReadonlySet<string> = new Set(['virtual:sleek/server', 'virtual:sleek/rpc'])

/**
 * The server-only files: none may be reachable from a browser entry. A file is server-only by its kind, the suffix
 * before its extension (`*.controller.ts`, `*.rpc.ts`, `*.layer.ts`), anywhere; or by the reserved name `_defaults.ts`
 * under the server directory. `sleekstack check` and the Vite plugin both read this one list, through `isServerOnly`.
 */
export const SERVER_ONLY: { readonly kinds: readonly string[]; readonly reserved: readonly string[] } = {
  kinds: ['controller', 'rpc', 'layer'],
  reserved: ['_defaults'],
}

/** Whether `file` is server-only (`SERVER_ONLY`) in an app whose server directory is `serverDir`; both absolute. */
export const isServerOnly = (file: string, serverDir: string): boolean => {
  const stem = /^(.+?)\.[cm]?[jt]sx?$/.exec(path.basename(file))?.[1]
  if (!stem) return false
  if (SERVER_ONLY.kinds.some((kind) => stem.endsWith(`.${kind}`))) return true
  const under = path.relative(serverDir, file)
  return SERVER_ONLY.reserved.includes(stem) && !path.isAbsolute(under) && under.split(/[\\/]/)[0] !== '..'
}

/** A method's written signature `(input) => Effect.Effect<A, E, R>`: its types and their Schema description. */
export interface MethodSignature<Success extends TypeSchema | undefined = TypeSchema> {
  /** The parameter's type; undefined for a method without one. */
  readonly input: ts.Type | undefined
  readonly success: ts.Type
  readonly error: ts.Type
  readonly requires: ts.Type
  readonly schema: MethodSchema<Success>
}

/** The program a signature is read in; `serverDir` (absolute) scopes the server-only modules. */
export interface SignatureContext {
  readonly program: ts.Program
  readonly checker: ts.TypeChecker
  readonly root: string
  readonly serverDir: string
}

/** What a caller accepts beyond the shared rules. */
interface Accept {
  /** Refuses a parameter type, returning why. */
  readonly input?: (type: ts.Type) => string | undefined
  /** `'any'`: `E` may be any type and is not read (a Controller's never crosses the wire). Default: tagged errors. */
  readonly errors?: 'any'
}

const hasAny = (n: ts.Node): boolean => n.kind === ts.SyntaxKind.AnyKeyword || !!ts.forEachChild(n, hasAny)
/** `any` in the signature as written: its type parameters, parameter types and return type, never a body. */
const writesAny = (sig: ts.SignatureDeclaration) =>
  [...(sig.typeParameters ?? []), ...sig.parameters.map((p) => p.type), sig.type].some((n) => n && hasAny(n))
const isAny = (t: ts.Type) => !!(t.flags & ts.TypeFlags.Any)

/**
 * The signature reader Controller and RPC methods share: `sig` as written, one parameter or none,
 * no `any`, returning a written `Effect.Effect<A, E, R>`, or, for a generator method of a class, a written `Gen<A, E, R>`
 * (`E` and `R` default to `never`). With `returns: 'optional'` an Effect return type may be left out: the inferred one
 * must still be an Effect, and there is no success Schema. A refusal is `Unreadable` (the method's shape) or
 * `NotSerializable`.
 */
export function readSignature(
  ctx: SignatureContext,
  sig: ts.SignatureDeclaration,
  accept: Accept & { readonly returns: 'optional' },
): MethodSignature<TypeSchema | undefined> | Unreadable | NotSerializable
export function readSignature(
  ctx: SignatureContext,
  sig: ts.SignatureDeclaration,
  accept: Accept,
): MethodSignature | Unreadable | NotSerializable
export function readSignature(
  ctx: SignatureContext,
  sig: ts.SignatureDeclaration,
  accept: Accept & { readonly returns?: 'optional' },
): MethodSignature<TypeSchema | undefined> | Unreadable | NotSerializable {
  const { checker } = ctx
  const effect = 'does not return an `Effect.Effect<A, E>`'
  if (!sig.type && accept.returns !== 'optional')
    return new Unreadable(sig, 'needs an explicit function type `(input) => Effect.Effect<A, E>`')
  if (writesAny(sig)) return new Unreadable(sig, 'is typed with `any`; write out the types')
  if (sig.parameters.length > 1)
    return new Unreadable(sig.parameters[1]!, 'takes more than one parameter; pass one object')
  const param = sig.parameters[0]
  const input = param ? checker.getTypeAtLocation(param) : undefined
  const at = sig.type ?? sig
  let types: readonly (ts.Type | undefined)[]
  if (ts.isMethodDeclaration(sig) && sig.asteriskToken) {
    // A generator method's `Gen<A, E, R>` is read from its written type arguments: the type it names is a `Generator`.
    const gen = sig.type && genOf(sig.type, checker)
    if (!gen)
      return new Unreadable(
        at,
        'does not return a written `Gen<A, E, R>`; write the return type `Gen<A, E, R>` imported from `@sleekstack/start`',
      )
    const [a, e, r] = gen.typeArguments ?? []
    types = [a, e, r].map((n) => (n ? checker.getTypeFromTypeNode(n) : checker.getNeverType()))
  } else {
    const inferred = checker.getSignatureFromDeclaration(sig)
    const ret = sig.type
      ? checker.getTypeFromTypeNode(sig.type)
      : inferred && checker.getReturnTypeOfSignature(inferred)
    if (!ret || libId(ret.aliasSymbol ?? ret.getSymbol(), checker) !== EFFECT) return new Unreadable(at, effect)
    types = checker.getTypeArguments(ret as ts.TypeReference)
  }
  const [success, error, requires] = types
  if (!success || !error || !requires) return new Unreadable(at, effect)
  if ([input, success, error, requires].some((t) => t && isAny(t)))
    return new Unreadable(sig, 'is typed with `any`; write out the types')
  const refused = param && input && accept.input?.(input)
  if (refused) return new Unreadable(param, refused)
  const schema = methodSchema(
    { ...ctx, serverOnly: (file) => isServerOnly(file, ctx.serverDir) },
    { input, success, error: accept.errors === 'any' ? undefined : error, written: sig },
  )
  return schema instanceof NotSerializable || schema instanceof Unreadable
    ? schema
    : { input, success, error, requires, schema }
}

/** `n`'s location, its file relative to `root`. */
export const locationOf = (root: string, n: ts.Node): Location => {
  const sf = n.getSourceFile()
  const start = sf.getLineAndCharacterOfPosition(n.getStart(sf))
  const end = sf.getLineAndCharacterOfPosition(n.getEnd())
  return {
    file: path.relative(root, sf.fileName),
    line: start.line + 1,
    column: start.character + 1,
    endLine: end.line + 1,
    endColumn: end.character + 1,
  }
}

/** A Tag's Context key: the literal `key` of its class, else its name. */
export const contextKey = (t: ts.Type, checker: ts.TypeChecker): string => {
  const sym = t.getSymbol()
  const key = sym && checker.getPropertyOfType(checker.getTypeOfSymbol(sym), 'key')
  const type = key && checker.getTypeOfSymbol(key)
  return type?.isStringLiteral() ? type.value : (sym?.getName() ?? checker.typeToString(t))
}

/** Every source file of the program, inside the project or not: no declarations, dependencies or tests. */
export const programSourcesOf = (program: ts.Program, root: string): ts.SourceFile[] =>
  program
    .getSourceFiles()
    .filter(
      (sf) =>
        !sf.isDeclarationFile &&
        !program.isSourceFileFromExternalLibrary(sf) &&
        !/[\\/]node_modules[\\/]/.test(sf.fileName) &&
        !TEST_FILE.test(path.relative(root, sf.fileName)),
    )

/** The project's own source files: its root files, without declarations, `node_modules` and tests. */
export const sourcesOf = (program: ts.Program, root: string): ts.SourceFile[] =>
  program
    .getSourceFiles()
    .filter(
      (sf) =>
        !sf.isDeclarationFile &&
        !/[\\/]node_modules[\\/]/.test(sf.fileName) &&
        program.getRootFileNames().includes(sf.fileName) &&
        !TEST_FILE.test(path.relative(root, sf.fileName)),
    )

/** `ROut` and `RIn` of a Layer type; undefined when it is not a Layer. */
export const layerTypes = (
  type: ts.Type,
  checker: ts.TypeChecker,
): { readonly out: ts.Type; readonly in: ts.Type } | undefined => {
  if (libId(type.aliasSymbol ?? type.getSymbol(), checker) !== LAYER) return undefined
  const [out, , rIn] = checker.getTypeArguments(type as ts.TypeReference)
  return out && rIn ? { out, in: rIn } : undefined
}

/** A union's members; none for `never`. */
export const membersOf = (t: ts.Type): ts.Type[] => (t.flags & ts.TypeFlags.Never ? [] : t.isUnion() ? t.types : [t])

/** `serverDir`: the server directory, relative to the tsconfig directory (default `server`); it scopes `_defaults.ts`. */
export function analyzeServerFiles(opts: { readonly project: string; readonly serverDir?: string }): {
  readonly errors: readonly AnalyzeError[]
} {
  const { root, program } = programOf(opts.project)
  const serverDir = path.resolve(root, opts.serverDir ?? 'server')
  const errors: AnalyzeError[] = []
  serverFilesInClientGraph(
    program,
    sourcesOf(program, root),
    (n, message) => errors.push(analyzeError('ServerFileInClientGraph', message, locationOf(root, n))),
    { root, serverDir },
  )
  return { errors }
}

/** The specifiers `sf` imports values from (statically or dynamically), each with its statement; `import type` and imports of only types are erased, so left out. */
const valueImports = (sf: ts.SourceFile): Array<{ readonly spec: string; readonly at: ts.Node }> => {
  const out: Array<{ spec: string; at: ts.Node }> = []
  const typesOnly = (b: ts.NamedImportBindings | ts.NamedExportBindings | undefined) =>
    !!b &&
    (ts.isNamedImports(b) || ts.isNamedExports(b)) &&
    b.elements.length > 0 &&
    b.elements.every((e) => e.isTypeOnly)
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n)) {
      const c = n.importClause
      if (!(c && (c.isTypeOnly || (!c.name && typesOnly(c.namedBindings)))) && ts.isStringLiteral(n.moduleSpecifier))
        out.push({ spec: n.moduleSpecifier.text, at: n })
    } else if (ts.isExportDeclaration(n)) {
      if (n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) && !n.isTypeOnly && !typesOnly(n.exportClause))
        out.push({ spec: n.moduleSpecifier.text, at: n })
    } else {
      if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const arg = n.arguments[0]
        if (arg && ts.isStringLiteralLike(arg)) out.push({ spec: arg.text, at: n })
      }
      ts.forEachChild(n, visit)
    }
  }
  visit(sf)
  return out
}

/**
 * `ServerFileInClientGraph`: from every module importing `virtual:sleek/server` or `virtual:sleek/rpc` (a browser entry), walks the value
 * imports and reports each server-only file reached, once, at the importing statement with the shortest chain.
 */
const serverFilesInClientGraph = (
  program: ts.Program,
  sources: readonly ts.SourceFile[],
  report: (at: ts.Node, message: string) => void,
  { root, serverDir }: { readonly root: string; readonly serverDir: string },
) => {
  const resolve = (spec: string, from: ts.SourceFile) => {
    const file = ts.resolveModuleName(spec, from.fileName, program.getCompilerOptions(), ts.sys).resolvedModule
      ?.resolvedFileName
    const sf = file && program.getSourceFile(file)
    return sf && !sf.isDeclarationFile && !/[\\/]node_modules[\\/]/.test(sf.fileName) ? sf : undefined
  }
  const rel = (sf: ts.SourceFile) => path.relative(root, sf.fileName)
  const queue = sources.filter((sf) => valueImports(sf).some((i) => CLIENT_MODULES.has(i.spec)))
  /** Each reached module's chain from its browser entry. */
  const chains = new Map(queue.map((sf) => [sf, [rel(sf)]]))
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i]!
    for (const { spec, at } of valueImports(from)) {
      const to = resolve(spec, from)
      if (!to || chains.has(to)) continue
      const chain = [...chains.get(from)!, rel(to)]
      chains.set(to, chain)
      // Not walked further: what a server file imports is server code.
      if (isServerOnly(to.fileName, serverDir))
        report(at, `The server-only "${rel(to)}" is reachable from the browser: ${chain.join(' -> ')}`)
      else queue.push(to)
    }
  }
}
