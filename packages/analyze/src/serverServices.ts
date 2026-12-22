/**
 * packages/analyze/src/serverServices.ts
 *
 * The signature reader the Controller and RPC passes share, the server-only files (`SERVER_ONLY`), and the pass
 * reporting each server-only file reachable from a browser entry (`ServerFileInClientGraph`).
 */

import * as path from 'node:path'
import ts from 'typescript'
import { analyzeError } from './errorCodes.js'
import { libId, programOf, TEST_FILE } from './extract.js'
import type { AnalyzeError, Location } from './model.js'
import { genOf, type MethodSchema, methodSchema, NotSerializable, type TypeSchema, Unreadable } from './typeSchema.js'

const EFFECT = 'effect/Effect#Effect'
const LAYER = 'effect/Layer#Layer'
/** A module importing one of these is a browser entry. */
const CLIENT_MODULES: ReadonlySet<string> = new Set(['virtual:sleek/server', 'virtual:sleek/rpc'])

/**
 * The server-only files: none may be reachable from a browser entry. A file is server-only by its kind, the suffix
 * before its extension (`*.rpc.ts`, `*.layer.ts`), anywhere; by a reserved name under the app directory: a
 * Controller (`route.ts`) or a `_defaults.ts`; or by its folder: anything in a module's `services/`
 * (`<modulesDir>/<name>/services/`). `sleekstack check` and the Vite plugin both read this one list, through
 * `isServerOnly`.
 */
export const SERVER_ONLY: {
  readonly kinds: readonly string[]
  readonly reserved: readonly string[]
  readonly folder: string
} = {
  kinds: ['rpc', 'layer'],
  reserved: ['route', '_defaults'],
  folder: 'services',
}

/** An app's directories, absolute: the app directory and the modules directory. */
export interface AppDirs {
  readonly appDir: string
  readonly modulesDir: string
}

/** The `AppDirs` of the app at `root` from options relative to it (defaults `app` and `modules`). */
export const appDirsOf = (root: string, opts: { readonly appDir?: string; readonly modulesDir?: string }): AppDirs => ({
  appDir: path.resolve(root, opts.appDir ?? 'app'),
  modulesDir: path.resolve(root, opts.modulesDir ?? 'modules'),
})

/** `file`'s path segments under `dir`, or undefined when it is outside. */
const segmentsUnder = (dir: string, file: string) => {
  const under = path.relative(dir, file)
  const parts = under.split(/[\\/]/)
  return path.isAbsolute(under) || parts[0] === '..' ? undefined : parts
}

/** Whether `file` (absolute) is server-only (`SERVER_ONLY`) in the app with these directories. */
export const isServerOnly = (file: string, { appDir, modulesDir }: AppDirs): boolean => {
  const stem = /^(.+?)\.[cm]?[jt]sx?$/.exec(path.basename(file))?.[1]
  if (!stem) return false
  if (SERVER_ONLY.kinds.some((kind) => stem.endsWith(`.${kind}`))) return true
  if (SERVER_ONLY.reserved.includes(stem) && segmentsUnder(appDir, file)) return true
  return segmentsUnder(modulesDir, file)?.[1] === SERVER_ONLY.folder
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

/** The program a signature is read in; `appDir` and `modulesDir` (absolute) scope the server-only modules. */
export interface SignatureContext extends AppDirs {
  readonly program: ts.Program
  readonly checker: ts.TypeChecker
  readonly root: string
}

/** What a caller accepts beyond the shared rules. */
interface Accept {
  /** Refuses a parameter type, returning why. */
  readonly input?: (type: ts.Type) => string | undefined
  /** Accept a success type without generating a wire Schema. */
  readonly skipSuccess?: (type: ts.Type) => boolean
  /** `'any'`: `E` may be any type and is not read (a Controller's never crosses the wire). Default: tagged errors. */
  readonly errors?: 'any'
}

const hasAny = (n: ts.Node): boolean => n.kind === ts.SyntaxKind.AnyKeyword || !!ts.forEachChild(n, hasAny)
/** `any` in the signature as written: its type parameters, parameter types and return type, never a body. */
const writesAny = (sig: ts.SignatureDeclaration) =>
  [...(sig.typeParameters ?? []), ...sig.parameters.map((p) => p.type), sig.type].some((n) => n && hasAny(n))
const isAny = (t: ts.Type) => !!(t.flags & ts.TypeFlags.Any)

// shortcut: `getUnionType` is the checker's internal API (there since TypeScript 2); replace it if a release drops it.
const unionOf = (checker: ts.TypeChecker, types: readonly ts.Type[]): ts.Type =>
  (checker as unknown as { getUnionType(types: readonly ts.Type[]): ts.Type }).getUnionType(types)

/**
 * `A`, `E` and `R` of an inferred `function*` return type `Generator<Y, A, N>`: `E` and `R` are the unions of each
 * yielded Effect's, as `Effect.gen` reads them. Undefined when it is not a `Generator` or yields a non-Effect.
 */
export const generatorTypes = (t: ts.Type, checker: ts.TypeChecker): readonly ts.Type[] | undefined => {
  if (t.getSymbol()?.getName() !== 'Generator') return undefined
  const [yielded, success] = checker.getTypeArguments(t as ts.TypeReference)
  if (!yielded || !success) return undefined
  const effects = membersOf(yielded).map((m) =>
    libId(m.aliasSymbol ?? m.getSymbol(), checker) === EFFECT ? checker.getTypeArguments(m as ts.TypeReference) : [],
  )
  if (effects.some((args) => args.length < 3)) return undefined
  return [
    success,
    unionOf(
      checker,
      effects.map((a) => a[1]!),
    ),
    unionOf(
      checker,
      effects.map((a) => a[2]!),
    ),
  ]
}

/**
 * The signature reader Controller and RPC methods share: `sig` as written, one parameter or none,
 * no `any`, returning a written `Effect.Effect<A, E, R>`, or, for a generator (a class's generator method or a
 * `function*`), a written `Gen<A, E, R>` (`E` and `R` default to `never`). With `returns: 'optional'` the return type
 * of a function or a `function*` may be left out: the inferred one must still be an Effect, or a `Generator` of Effects
 * (`E` and `R` read from what it yields, as `Effect.gen` reads them), and there is no success Schema. With
 * `returns: 'inferred'` the success Schema is read from the inferred `A` instead: the same Schema encodes it on the
 * server and decodes it in the client, so its structural type is the wire's. A class's generator method writes its
 * `Gen` either way. A refusal is `Unreadable` (the method's shape) or `NotSerializable`.
 */
export function readSignature(
  ctx: SignatureContext,
  sig: ts.SignatureDeclaration,
  accept: Accept & { readonly returns: 'optional' },
): MethodSignature<TypeSchema | undefined> | Unreadable | NotSerializable
export function readSignature(
  ctx: SignatureContext,
  sig: ts.SignatureDeclaration,
  accept: Accept & { readonly returns: 'inferred' },
): MethodSignature | Unreadable | NotSerializable
export function readSignature(
  ctx: SignatureContext,
  sig: ts.SignatureDeclaration,
  accept: Accept,
): MethodSignature | Unreadable | NotSerializable
export function readSignature(
  ctx: SignatureContext,
  sig: ts.SignatureDeclaration,
  accept: Accept & { readonly returns?: 'optional' | 'inferred' },
): MethodSignature<TypeSchema | undefined> | Unreadable | NotSerializable {
  const { checker } = ctx
  const effect = 'does not return an `Effect.Effect<A, E>`'
  if (!sig.type && !accept.returns)
    return new Unreadable(sig, 'needs an explicit function type `(input) => Effect.Effect<A, E>`')
  if (writesAny(sig)) return new Unreadable(sig, 'is typed with `any`; write out the types')
  if (sig.parameters.length > 1)
    return new Unreadable(sig.parameters[1]!, 'takes more than one parameter; pass one object')
  const param = sig.parameters[0]
  const input = param ? checker.getTypeAtLocation(param) : undefined
  const at = sig.type ?? sig
  let types: readonly (ts.Type | undefined)[]
  const generator =
    (ts.isMethodDeclaration(sig) || ts.isFunctionDeclaration(sig) || ts.isFunctionExpression(sig)) &&
    !!sig.asteriskToken
  const writeGen =
    'does not return a written `Gen<A, E, R>`; write the return type `Gen<A, E, R>` imported from `@sleekstack/start`'
  if (generator && !sig.type && !ts.isMethodDeclaration(sig)) {
    const inferred = checker.getSignatureFromDeclaration(sig)
    const read = inferred && generatorTypes(checker.getReturnTypeOfSignature(inferred), checker)
    if (!read) return new Unreadable(at, 'yields something other than an Effect')
    types = read
  } else if (generator) {
    // A generator's `Gen<A, E, R>` is read from its written type arguments: the type it names is a `Generator`.
    const gen = sig.type && genOf(sig.type, checker)
    if (!gen) return new Unreadable(at, writeGen)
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
    { ...ctx, serverOnly: (file) => isServerOnly(file, ctx) },
    {
      input,
      success: accept.skipSuccess?.(success) ? undefined : success,
      error: accept.errors === 'any' ? undefined : error,
      written: sig,
      inferSuccess: accept.returns === 'inferred',
    },
  )
  return schema instanceof NotSerializable || schema instanceof Unreadable
    ? schema
    : { input, success, error, requires, schema }
}

/**
 * The types of a method inherited from a Collection or Detail Controller, read as `readSignature` reads a written one:
 * its one input and its `Gen<A, E, R>`. `cls` is the inheriting class, where a refusal points.
 */
export function readInherited(
  ctx: SignatureContext,
  cls: ts.ClassLikeDeclaration,
  method: ts.Signature,
  accept: Accept,
): MethodSignature | Unreadable | NotSerializable {
  const { checker } = ctx
  const [param, extra] = method.parameters
  if (extra) return new Unreadable(cls, 'inherits a method that takes more than one parameter')
  const input = param ? checker.getTypeOfSymbol(param) : undefined
  const types = generatorTypes(checker.getReturnTypeOfSignature(method), checker)
  if (!types) return new Unreadable(cls, 'inherits a method that does not return a `Gen<A, E, R>`')
  const [success, error, requires] = types as [ts.Type, ts.Type, ts.Type]
  if ([input, success, error, requires].some((t) => t && isAny(t)))
    return new Unreadable(cls, 'inherits a method typed with `any`; write out the types of its definition')
  const refused = input && accept.input?.(input)
  if (refused) return new Unreadable(cls, refused)
  const schema = methodSchema(
    { ...ctx, serverOnly: (file) => isServerOnly(file, ctx) },
    { input, success, error: accept.errors === 'any' ? undefined : error, written: cls },
  )
  // With no written signature, the success Schema is always read.
  return schema instanceof NotSerializable || schema instanceof Unreadable
    ? schema
    : { input, success, error, requires, schema: schema as MethodSchema<TypeSchema> }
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

/**
 * `appDir` (default `app`) scopes `route.ts` and `_defaults.ts`, and `modulesDir` (default `modules`) the modules'
 * `services/`; both relative to the tsconfig directory.
 */
export function analyzeServerFiles(opts: {
  readonly project: string
  readonly appDir?: string
  readonly modulesDir?: string
}): {
  readonly errors: readonly AnalyzeError[]
} {
  const { root, program } = programOf(opts.project)
  const dirs = appDirsOf(root, opts)
  const errors: AnalyzeError[] = []
  serverFilesInClientGraph(
    program,
    sourcesOf(program, root),
    (n, message) => errors.push(analyzeError('ServerFileInClientGraph', message, locationOf(root, n))),
    { root, dirs },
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
  { root, dirs }: { readonly root: string; readonly dirs: AppDirs },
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
      if (isServerOnly(to.fileName, dirs))
        report(at, `The server-only "${rel(to)}" is reachable from the browser: ${chain.join(' -> ')}`)
      else queue.push(to)
    }
  }
}
