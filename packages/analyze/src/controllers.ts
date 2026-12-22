/**
 * packages/analyze/src/controllers.ts
 *
 * The Controller pass: every `route.ts` under the app directory, its route (the one derivation the Vite plugin shares) and its
 * methods, read through the shared signature reader. The services a method requires must come from the request
 * services, a Layer File or a `wrap` above it, and so must those a `wrap`'s result requires, from a `wrap` above that
 * one.
 */

import * as path from 'node:path'
import ts from 'typescript'
import { analyzeError } from './errorCodes.js'
import { libId, programOf, unwrap } from './extract.js'
import { readLayerFiles } from './layerFiles.js'
import type { AnalyzeCode, AnalyzeError, Location } from './model.js'
import {
  appDirsOf,
  generatorTypes,
  locationOf,
  membersOf,
  type MethodSignature,
  programSourcesOf,
  readInherited,
  readSignature,
  sourcesOf,
} from './serverServices.js'
import { declaredErrorsOf, NotSerializable, type TypeSchema, Unreadable } from './typeSchema.js'

export const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const
export type ControllerMethodName = (typeof METHODS)[number]
const isMethod = (name: string): name is ControllerMethodName => (METHODS as readonly string[]).includes(name)
/** The methods that may declare a `body`. */
const BODY: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const INPUT = ['params', 'query', 'body']
/** A Controller file is named `route.ts`. */
export const CONTROLLER = /(^|[\\/])route\.ts$/
const DEFAULTS = '_defaults.ts'
const EFFECT = 'effect/Effect#Effect'
const CLASS_BASE = 'start/class#Controller'
/** Identify inherited Controller Methods by their brand, not by the factory name. */
const ACTION_CONTROLLER = '~sleekstack/action-controller'
const ACTION_CONTROLLER_BRAND = `start/action-set#${ACTION_CONTROLLER}`
/** Map each inherited Controller Method to the hook that supplies its OpenAPI summary. */
const METHOD_ACTIONS: Readonly<Record<string, Partial<Record<ControllerMethodName, string>>>> = {
  collection: { GET: 'list', POST: 'create' },
  detail: { GET: 'retrieve', PUT: 'update', PATCH: 'update', DELETE: 'destroy' },
}
/** The services `start` provides to every call (`RequestServices` of `@sleekstack/start`). */
const REQUEST_SERVICES: ReadonlySet<string> = new Set(
  ['Request', 'Cookies', 'ResponseHeaders', 'ResponseStatus', 'Dispatch'].map((name) => `start/services#${name}`),
)

const STATIC = /^[\w.~-]+$/
const PARAM = /^\[(\w+)\]$/
const SPLAT = /^\[\.\.\.(\w+)\]$/
const GROUP = /^\([\w.~-]+\)$/

/**
 * The written signature of a Controller method: an exported function, or a variable holding or typed as one, or a
 * method of a class Controller.
 */
export const signatureOf = (decl: ts.Declaration | undefined): ts.SignatureDeclaration | undefined => {
  if (decl && (ts.isFunctionDeclaration(decl) || ts.isMethodDeclaration(decl))) return decl
  if (!decl || !ts.isVariableDeclaration(decl)) return undefined
  if (decl.type) return ts.isFunctionTypeNode(decl.type) ? decl.type : undefined
  const init = decl.initializer && unwrap(decl.initializer)
  return init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) ? init : undefined
}

/**
 * The default export of `sf` when it is a class, with the `Controller(...)` call it extends directly (undefined when it
 * extends anything else), or the base with inherited Controller Methods (`actionBase`): an Action Set's `collection`
 * or `detail`, or the result of `CollectionController(...)` or `DetailController(...)`.
 */
export const defaultClassOf = (sf: ts.SourceFile, checker: ts.TypeChecker) => {
  const module = checker.getSymbolAtLocation(sf)
  const exported = module && checker.getExportsOfModule(module).find((e) => e.name === 'default')
  const cls = (exported && exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported)
    ?.valueDeclaration
  if (!cls || !ts.isClassLike(cls)) return undefined
  const base = cls.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression
  const isController =
    base && ts.isCallExpression(base) && libId(checker.getSymbolAtLocation(base.expression), checker) === CLASS_BASE
  const brand = base && !isController && checker.getPropertyOfType(checker.getTypeAtLocation(cls), ACTION_CONTROLLER)
  return {
    cls,
    base: isController ? (base as ts.CallExpression) : undefined,
    actionBase: brand && libId(brand, checker) === ACTION_CONTROLLER_BRAND ? base : undefined,
    actionMetadata:
      brand && libId(brand, checker) === ACTION_CONTROLLER_BRAND ? checker.getTypeOfSymbol(brand) : undefined,
  }
}

/** Resolve the Action Set behind `Labels.collection()`, `notes.collection` or `DetailController({ ... })`. */
const definitionOf = (
  n: ts.Expression,
  checker: ts.TypeChecker,
  seen = new Set<ts.Node>(),
): ts.ObjectLiteralExpression | ts.ClassDeclaration | undefined => {
  const e = unwrap(n)
  if (seen.has(e)) return undefined
  seen.add(e)
  if (ts.isObjectLiteralExpression(e)) return e
  if (ts.isCallExpression(e)) {
    const callee = unwrap(e.expression)
    if (ts.isPropertyAccessExpression(callee) && ['collection', 'detail', 'route'].includes(callee.name.text))
      return definitionOf(callee.expression, checker, seen)
    return e.arguments[0] && definitionOf(e.arguments[0], checker, seen)
  }
  if (ts.isPropertyAccessExpression(e)) return definitionOf(e.expression, checker, seen)
  if (!ts.isIdentifier(e)) return undefined
  const local = checker.getSymbolAtLocation(e)
  const decl = (local && local.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(local) : local)?.valueDeclaration
  if (decl && ts.isClassDeclaration(decl)) return decl
  return decl && ts.isVariableDeclaration(decl) && decl.initializer
    ? definitionOf(decl.initializer, checker, seen)
    : undefined
}

export interface ControllerRoute {
  /** The Controller's folder from the app directory, such as `/api/articles/[slug]` or `/(admin)/users`. */
  readonly route: string
  /** The URL pattern in route table syntax, such as `/api/articles/:slug`. */
  readonly pattern: string
}

/**
 * The route of the Controller `file` (a `route.ts`) under `appDir`, both absolute: its folder, where `[id]` is `:id`,
 * `[...rest]` is `*rest` and a `(group)` adds no segment. Undefined under a `_` folder (private, not a route). Throws
 * naming the file when it is outside `appDir`, a folder has none of the forms, or a splat folder is not the last one.
 */
export const controllerRoute = (appDir: string, file: string): ControllerRoute | undefined => {
  const invalid = (why: string): never => {
    throw new Error(`sleekstack: invalid Controller file ${file}: ${why}`)
  }
  const rel = path.relative(appDir, file)
  if (path.isAbsolute(rel) || rel.split(/[\\/]/)[0] === '..')
    return invalid(`it is outside the app directory ${appDir}`)
  if (!CONTROLLER.test(file)) return invalid('a Controller file is named route.ts')
  const segments = rel.split(/[\\/]/).slice(0, -1)
  if (segments.some((s) => s.startsWith('_'))) return undefined
  const parts = segments
    .map((segment) => {
      const [, param] = PARAM.exec(segment) ?? []
      if (param) return `:${param}`
      const [, splat] = SPLAT.exec(segment) ?? []
      if (splat) return `*${splat}`
      if (GROUP.test(segment)) return ''
      if (STATIC.test(segment)) return segment
      return invalid(`folder "${segment}" is neither a name, a [param], a [...splat] nor a (group)`)
    })
    .filter((s) => s !== '')
  if (parts.slice(0, -1).some((s) => s.startsWith('*'))) return invalid('a [...splat] folder must be the last one')
  return { route: `/${segments.join('/')}`, pattern: `/${parts.join('/')}` }
}

export interface ControllerMethod {
  readonly summary?: string
  /** Server-only identities of declared Schema failures, without their fields. */
  readonly declaredErrors?: readonly { readonly identity: string; readonly tag: string }[]
  readonly name: ControllerMethodName
  readonly location: Location
  /** The services the method requires: its `R`. */
  readonly requires: ts.Type
  /**
   * `input` is `void` or an object of `params`, `query` and `body`, whose `number` and `boolean` under `params` and
   * `query` carry `codec: 'string'`. `success` is undefined when the return type is not written.
   */
  readonly schema: { readonly input: TypeSchema; readonly success: TypeSchema | undefined }
}

/** A Tag a class Controller declares in `Controller({ name: Tag })`, on `this` under `name`. */
export interface ControllerDependency {
  readonly name: string
  /** The type of the declared value (the Tag class, `typeof Tag`). */
  readonly tag: ts.Type
  readonly location: Location
}

export interface ControllerDecl extends ControllerRoute {
  /** The file, relative to the tsconfig directory. */
  readonly file: string
  /** `'functions'`: the methods are named exports; `'class'`: they are generator methods of the default-exported class. */
  readonly kind: 'functions' | 'class'
  /** The Tags a class Controller declares, in written order; empty for named exports. */
  readonly declared: readonly ControllerDependency[]
  /** The methods read without an error, in the order GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS. */
  readonly methods: readonly ControllerMethod[]
}

export interface ControllerReport {
  readonly controllers: readonly ControllerDecl[]
  readonly errors: readonly AnalyzeError[]
  /** The checker the `requires` types belong to. */
  readonly checker: ts.TypeChecker
}

/** `appDir` (default `app`) and `modulesDir` (default `modules`) are relative to the tsconfig directory. */
export function analyzeControllers(opts: {
  readonly project: string
  readonly appDir?: string
  readonly modulesDir?: string
}): ControllerReport {
  const { root, program, checker } = programOf(opts.project)
  const appDirs = appDirsOf(root, opts)
  const { appDir } = appDirs
  const errors: AnalyzeError[] = []
  const report = (code: AnalyzeCode, n: ts.Node, message: string) =>
    errors.push(analyzeError(code, message, locationOf(root, n)))
  const sources = sourcesOf(program, root)

  const resolve = (s: ts.Symbol) => (s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s)
  const exportsOf = (sf: ts.SourceFile) => {
    const module = checker.getSymbolAtLocation(sf)
    return module ? checker.getExportsOfModule(module) : []
  }
  /** `R` of an `Effect.Effect<A, E, R>` type, as its members. */
  const requiresOf = (t: ts.Type) => {
    if (libId(t.aliasSymbol ?? t.getSymbol(), checker) !== EFFECT) return undefined
    const r = checker.getTypeArguments(t as ts.TypeReference)[2]
    return r && membersOf(r)
  }

  const tagsOf = (types: readonly ts.Type[]) => types.flatMap((t) => t.getSymbol() ?? [])

  /**
   * The `wrap` export of `sf`: the services it discharges (its `next` requirements minus its result's) and those its
   * result requires (an untyped `any` requires nothing).
   */
  const wrapOf = (sf: ts.SourceFile) => {
    const wrap = exportsOf(sf).find((e) => e.name === 'wrap')
    const [sig] = wrap ? checker.getTypeOfSymbol(resolve(wrap)).getCallSignatures() : []
    const next = sig?.parameters[0]
    const inner = next && requiresOf(checker.getTypeOfSymbol(next))
    const outer = sig && requiresOf(checker.getReturnTypeOfSignature(sig))
    const kept = new Set(tagsOf(outer ?? []))
    return {
      at: wrap?.declarations?.[0] ?? sf,
      discharged: inner && outer ? tagsOf(inner).filter((s) => !kept.has(s)) : [],
      requires: (outer ?? []).filter((t) => !(t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))),
    }
  }
  /** `dir` relative to `from` as its segments; undefined when it is not under `from`. */
  const under = (from: string, dir: string) => {
    const rel = path.relative(from, dir)
    return path.isAbsolute(rel) || rel.split(/[\\/]/)[0] === '..' ? undefined : rel.split(/[\\/]/).filter(Boolean)
  }
  const defaults = new Map(
    sources.filter((sf) => path.basename(sf.fileName) === DEFAULTS).map((sf) => [path.dirname(sf.fileName), sf]),
  )
  /** Every `wrap` around `sf`, outer first: each `_defaults.ts` from the app directory down, then its own. */
  const wraps = (sf: ts.SourceFile) => {
    const dirs = under(appDir, path.dirname(sf.fileName))
    const chain = dirs
      ? [appDir, ...dirs.map((_, i) => path.join(appDir, ...dirs.slice(0, i + 1)))].flatMap(
          (dir) => defaults.get(dir) ?? [],
        )
      : []
    return [...chain, sf].map(wrapOf)
  }
  /** What the app provides to every call: the Layer Files. */
  const fromApp = new Set(
    readLayerFiles(programSourcesOf(program, root), checker).flatMap((f) =>
      'provides' in f ? tagsOf(f.provides) : [],
    ),
  )

  /** The Encoded type of the Schema a reference names. */
  const encodedOf = (ref: { readonly file: string; readonly name: string }) => {
    const sf = program.getSourceFile(path.resolve(root, ref.file))
    const value = sf && exportsOf(sf).find((e) => e.name === ref.name)
    const encoded = value && checker.getPropertyOfType(checker.getTypeOfSymbol(resolve(value)), 'Encoded')
    return encoded && checker.getTypeOfSymbol(encoded)
  }
  /** Whether `t` is a string (or `undefined`, an absent value); `arrays`: or an array of strings, as a query value may be. */
  const stringy = (t: ts.Type, arrays: boolean): boolean =>
    !!(t.flags & (ts.TypeFlags.StringLike | ts.TypeFlags.Undefined)) ||
    (t.isUnion() && t.types.every((m) => stringy(m, arrays))) ||
    (arrays && checker.isArrayType(t) && stringy(checker.getTypeArguments(t as ts.TypeReference)[0]!, false))
  /** Whether `t` is an object of `stringy` values (or `undefined`, an absent part). */
  const stringyObject = (t: ts.Type, arrays: boolean): boolean =>
    t.isUnion()
      ? t.types.every((m) => m.flags & ts.TypeFlags.Undefined || stringyObject(m, arrays))
      : !!(t.flags & ts.TypeFlags.Object || t.isIntersection()) &&
        !checker.isArrayType(t) &&
        checker.getPropertiesOfType(t).every((p) => stringy(checker.getTypeOfSymbol(p), arrays)) &&
        checker.getIndexInfosOfType(t).every((i) => stringy(i.type, arrays))

  /**
   * `params` or `query` with string codecs on its printed `number` and `boolean`, as a path or query string decodes to
   * it; throws an `Unreadable` at `at` naming what cannot. A query value may also be an array of them.
   */
  const fromStrings = (part: TypeSchema, key: 'params' | 'query', at: ts.Node): TypeSchema => {
    const arrays = key === 'query'
    const strings = `strings${arrays ? ' or arrays of strings' : ''}`
    const cannot = (where: string, t: TypeSchema): never => {
      const what = t.kind === 'literal' ? `the literal ${JSON.stringify(t.value)}` : `\`${t.kind}\``
      throw new Unreadable(at, `reads ${where} as ${what}; ${key} is an object of ${strings}`)
    }
    const fromRef = (t: TypeSchema & { readonly kind: 'ref' }, where: string, object: boolean) => {
      const encoded = encodedOf(t)
      if (encoded && (object ? stringyObject(encoded, arrays) : stringy(encoded, arrays))) return t
      throw new Unreadable(
        at,
        `reads ${where} from the Schema "${t.name}" of "${t.file}", which does not encode to ${object ? 'an object of ' : ''}${strings}`,
      )
    }
    const value = (t: TypeSchema, where: string, element: boolean): TypeSchema => {
      switch (t.kind) {
        case 'string':
        case 'undefined':
          return t
        case 'number':
        case 'boolean':
          return { kind: t.kind, codec: 'string' }
        case 'literal':
          return typeof t.value === 'string' ? t : cannot(where, t)
        case 'union':
          return { kind: 'union', members: t.members.map((m) => value(m, where, element)) }
        case 'array':
          return arrays && !element ? { ...t, element: value(t.element, `${where}[]`, true) } : cannot(where, t)
        case 'ref':
          return fromRef(t, where, false)
        default:
          return cannot(where, t)
      }
    }
    const object = (t: TypeSchema): TypeSchema => {
      switch (t.kind) {
        case 'object':
          return {
            kind: 'object',
            properties: t.properties.map((p) => ({ ...p, type: value(p.type, `${key}.${p.name}`, false) })),
          }
        case 'record':
          return { ...t, value: value(t.value, `${key}[string]`, false) }
        // `params?:` adds `undefined`.
        case 'union':
          return { kind: 'union', members: t.members.map(object) }
        case 'undefined':
          return t
        case 'ref':
          return fromRef(t, key, true)
        default:
          return cannot(key, t)
      }
    }
    return object(part)
  }

  /** The input check the reader runs on the parameter's type, before any Schema is built. */
  const inputRule =
    (method: ControllerMethodName) =>
    (t: ts.Type): string | undefined => {
      if (t.isUnion() || !(t.flags & ts.TypeFlags.Object || t.isIntersection()))
        return 'takes an input that is not one object `{ params?, query?, body? }`'
      for (const p of checker.getPropertiesOfType(t)) {
        if (!INPUT.includes(p.name))
          return `takes the unknown input key "${p.name}"; the input is \`{ params?, query?, body? }\``
        if (p.name === 'body' && !BODY.has(method))
          return `takes a \`body\`, which ${method} cannot have; only POST, PUT, PATCH and DELETE do`
      }
      return undefined
    }

  const response = checker.resolveName('Response', undefined, ts.SymbolFlags.Type, false)
  const skipSuccess = (type: ts.Type) =>
    !!(type.flags & ts.TypeFlags.Never) || (response !== undefined && type.getSymbol() === response)

  /** The method `name` written at `at` with the signature `sig` (undefined when it is not written as a function). */
  const methodOf = (
    route: ControllerRoute,
    name: ControllerMethodName,
    sig: ts.SignatureDeclaration | undefined,
    at: ts.Node,
  ): ControllerMethod | undefined => {
    if (!sig)
      return void report(
        'ControllerMethodShape',
        at,
        `Controller "${route.route}" ${name} is not written as a function; write \`export const ${name} = (input: { ... }) => ...\``,
      )
    const read = readSignature({ program, checker, root, ...appDirs }, sig, {
      returns: 'optional',
      errors: 'any',
      input: inputRule(name),
      skipSuccess,
    })
    return methodFrom(route, name, read, {
      signature: sig,
      param: sig.parameters[0] ?? sig,
      at,
      doc: at,
      typed: !!sig.type,
    })
  }

  /**
   * The Controller Method `name` from its read types. `signature` is where a type that cannot be serialized is reported,
   * `param` where its input is, `at` its location, `doc` the node whose JSDoc is its summary; `typed`: its result type
   * is written, so its declared errors are read.
   */
  const methodFrom = (
    route: ControllerRoute,
    name: ControllerMethodName,
    read: MethodSignature<TypeSchema | undefined> | Unreadable | NotSerializable,
    where: {
      readonly signature: ts.Node
      readonly param: ts.Node
      readonly at: ts.Node
      readonly doc: ts.Node | undefined
      readonly typed: boolean
    },
  ): ControllerMethod | undefined => {
    const label = `Controller "${route.route}" ${name}`
    const shape = (n: ts.Node, why: string) => void report('ControllerMethodShape', n, `${label} ${why}`)
    if (read instanceof Unreadable) return shape(read.at, read.why)
    if (read instanceof NotSerializable)
      return void report(
        'ServerServiceTypeNotSerializable',
        where.signature,
        `${label}: ${read.path} has type "${read.text}", which is not serializable (${read.why})`,
      )
    const { param, at } = where
    const { input } = read.schema
    if (input.kind === 'ref')
      return shape(param, 'reads its whole input from a Schema reference; reference a Schema for params, query or body')
    if (input.kind !== 'void' && input.kind !== 'object')
      return shape(param, 'takes an input that is not one object `{ params?, query?, body? }`')
    let marked: TypeSchema
    try {
      marked =
        input.kind === 'object'
          ? {
              kind: 'object',
              properties: input.properties.map((p) =>
                p.name === 'params' || p.name === 'query' ? { ...p, type: fromStrings(p.type, p.name, param) } : p,
              ),
            }
          : input
    } catch (e) {
      if (e instanceof Unreadable) return shape(e.at, e.why)
      throw e
    }
    const wanted = route.pattern.split('/').flatMap((s) => /^[:*](\w+)\??$/.exec(s)?.[1] ?? [])
    const params = read.input && checker.getPropertyOfType(read.input, 'params')
    const keys = params
      ? checker.getPropertiesOfType(checker.getNonNullableType(checker.getTypeOfSymbol(params))).map((p) => p.name)
      : []
    const list = (names: readonly string[]) => (names.length ? names.map((n) => `"${n}"`).join(', ') : 'none')
    if (keys.length !== wanted.length || keys.some((k) => !wanted.includes(k)))
      return void report(
        'ControllerParamsMismatch',
        param,
        `${label} declares params ${list(keys)}, but its path ${route.pattern} has ${list(wanted)}`,
      )
    const declaredErrors = where.typed ? declaredErrorsOf(read.error, checker, root) : []
    const doc = where.doc && ts.getJSDocCommentsAndTags(where.doc).find(ts.isJSDoc)
    const summary = ts.getTextOfJSDocComment(doc?.comment)?.trim().replace(/\s+/g, ' ')
    return {
      name,
      ...(summary && { summary }),
      ...(declaredErrors.length && { declaredErrors }),
      location: locationOf(root, at),
      requires: read.requires,
      schema: { input: marked, success: read.schema.success },
    }
  }

  /**
   * The methods of a default-exported class extending `Controller(...)` directly (R3): each HTTP-named member a
   * generator method with a written `Gen<A, E, R>`, read as a named export is.
   */
  const classMethods = (
    route: ControllerRoute,
    cls: ts.ClassLikeDeclaration,
    actionBase: ts.Expression | undefined,
    actionMetadata: ts.Type | undefined,
  ): ControllerMethod[] => {
    const methods: ControllerMethod[] = []
    let named = false
    const written = new Set<string>()
    for (const member of cls.members) {
      const name = member.name && ts.isIdentifier(member.name) ? member.name.text : ''
      if (!isMethod(name)) continue
      named = true
      written.add(name)
      const generator =
        ts.isMethodDeclaration(member) &&
        member.asteriskToken &&
        !ts.getModifiers(member)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)
      if (!generator) {
        report(
          'ControllerMethodShape',
          member,
          `Controller "${route.route}" ${name} is not a generator method of the class; write \`*${name}(input: { ... }): Gen<A, E, R> { ... }\``,
        )
        continue
      }
      const method = methodOf(route, name, signatureOf(member), member)
      if (method) methods.push(method)
    }

    const instance = checker.getTypeAtLocation(cls)
    const definition = actionBase && definitionOf(actionBase, checker)
    const scope = actionMetadata?.getProperty('scope')
    const scopeType = scope && checker.getTypeOfSymbol(scope)
    // A `route(methods)` names its own action per HTTP method, in its metadata's `actions`.
    const routed = actionMetadata?.getProperty('actions')
    const endpoints =
      scopeType?.isStringLiteral() && scopeType.value === 'route' && routed
        ? Object.fromEntries(
            checker.getPropertiesOfType(checker.getTypeOfSymbol(routed)).flatMap((p) => {
              const t = checker.getTypeOfSymbol(p)
              return t.isStringLiteral() ? [[p.name, t.value]] : []
            }),
          )
        : scopeType?.isStringLiteral()
          ? METHOD_ACTIONS[scopeType.value]
          : undefined
    const projected = actionMetadata?.getProperty('methods')
    const actionMethods = projected && checker.getTypeOfSymbol(projected)
    for (const name of METHODS) {
      if (written.has(name)) continue
      const action = endpoints?.[name]
      if (!action) continue
      const prop = actionMethods?.getProperty(name)
      const [sig] = prop ? checker.getTypeOfSymbol(prop).getCallSignatures() : []
      if (!sig) continue
      named = true
      const member = instance.getProperty(action)?.valueDeclaration
      const hook =
        member && member.parent && ts.isClassLike(member.parent)
          ? member
          : definition && ts.isClassDeclaration(definition)
            ? checker.getTypeAtLocation(definition).getProperty(action)?.valueDeclaration
            : definition?.properties.find((p) => p.name && ts.isIdentifier(p.name) && p.name.text === action)
      if (member === hook && member) {
        const actionSig = ts.isMethodDeclaration(member) && checker.getSignatureFromDeclaration(member)
        const result = actionSig && checker.getReturnTypeOfSignature(actionSig)
        if (
          !result ||
          (libId(result.aliasSymbol ?? result.getSymbol(), checker) !== EFFECT && !generatorTypes(result, checker))
        ) {
          report(
            'ControllerMethodShape',
            member,
            `Controller "${route.route}" ${action} must be a class method that yields Effects or returns an Effect`,
          )
          continue
        }
      }
      const read = readInherited({ program, checker, root, ...appDirs }, cls, sig, {
        errors: 'any',
        input: inputRule(name),
      })
      const method = methodFrom(route, name, read, {
        signature: cls,
        param: cls,
        at: hook ?? cls,
        doc: hook,
        typed: true,
      })
      if (method) methods.push(method)
    }
    if (!named)
      report(
        'ControllerMethodShape',
        cls,
        `Controller "${route.route}" default-exports a class with no HTTP-named generator method; name a method ${METHODS.join(', ')}`,
      )
    return methods
  }
  /** The default export of `sf` when it is a class extending `Controller(...)` directly, with its declared Tags. */
  const controllerClassOf = (sf: ts.SourceFile, route: ControllerRoute) => {
    const found = defaultClassOf(sf, checker)
    if (!found) return undefined
    const { cls, base, actionBase, actionMetadata } = found
    if (!base && !actionBase) {
      report(
        'ControllerMethodShape',
        cls,
        `Controller "${route.route}" default-exports a class that does not extend \`Controller(...)\` of @sleekstack/start directly; write \`export default class extends Controller({ ... }) { ... }\``,
      )
      return null
    }
    const deps = base?.arguments[0]
    const declaredTags = actionMetadata?.getProperty('dependencies')
    const tags = deps ? checker.getTypeAtLocation(deps) : declaredTags && checker.getTypeOfSymbol(declaredTags)
    const declared =
      tags?.getProperties().map((p) => ({
        name: p.name,
        tag: checker.getTypeOfSymbol(p),
        location: locationOf(root, p.valueDeclaration ?? deps ?? cls),
      })) ?? []
    return { cls, declared, actionBase, actionMetadata }
  }

  const controllers: ControllerDecl[] = []
  /** A `_defaults.ts` wrap is checked for each Controller beneath it, and reported once per missing service. */
  const reportedWraps = new Set<string>()
  for (const sf of sources.filter((s) => CONTROLLER.test(s.fileName) && under(appDir, s.fileName))) {
    let route: ControllerRoute | undefined
    try {
      route = controllerRoute(appDir, sf.fileName)
    } catch (e) {
      report('Unresolvable', sf, (e as Error).message)
      continue
    }
    if (!route) continue
    const controllerClass = controllerClassOf(sf, route)
    const methods: ControllerMethod[] = controllerClass
      ? classMethods(route, controllerClass.cls, controllerClass.actionBase, controllerClass.actionMetadata)
      : []
    for (const exported of exportsOf(sf)) {
      const name = exported.getName()
      // A type export is erased: never served.
      if (!(resolve(exported).flags & ts.SymbolFlags.Value)) continue
      if (controllerClass && isMethod(name))
        report(
          'ControllerMethodShape',
          exported.declarations?.[0] ?? sf,
          `Controller "${route.route}" exports "${name}" beside its default class; a file is one form, so make it a generator method of the class`,
        )
      else if (isMethod(name)) {
        const method = methodOf(
          route,
          name,
          signatureOf(resolve(exported).valueDeclaration),
          exported.declarations?.[0] ?? sf,
        )
        if (method) methods.push(method)
      } else if ((name === 'default' && controllerClass === undefined) || isMethod(name.toUpperCase()))
        report(
          'ControllerMethodShape',
          exported.declarations?.[0] ?? sf,
          `Controller "${route.route}" exports "${name}", which is not served; a method is a named export ${METHODS.join(', ')}`,
        )
    }
    const provided = new Set<ts.Symbol>()
    const isProvided = (tag: ts.Symbol | undefined) =>
      tag && (REQUEST_SERVICES.has(libId(tag, checker) ?? '') || fromApp.has(tag) || provided.has(tag))
    // A wrap's result runs inside the wraps above it only, so only they discharge what it requires.
    for (const wrap of wraps(sf)) {
      for (const t of wrap.requires) {
        const tag = t.getSymbol()
        const name = tag?.getName() ?? checker.typeToString(t)
        const at = locationOf(root, wrap.at)
        if (isProvided(tag) || reportedWraps.has(`${at.file}#${name}`)) continue
        reportedWraps.add(`${at.file}#${name}`)
        errors.push(
          analyzeError(
            'MissingDependency',
            `The wrap of "${at.file}" requires "${name}", which no wrap above it and no Layer File provides`,
            at,
          ),
        )
      }
      for (const tag of wrap.discharged) provided.add(tag)
    }
    // A declared Tag is resolved where the method runs, so it is provided as the method's `R` is (R4).
    const className = `class${controllerClass?.cls.name ? ` ${controllerClass.cls.name.text}` : ''}`
    for (const dep of controllerClass?.declared ?? []) {
      const tag = dep.tag.getSymbol()
      if (isProvided(tag)) continue
      errors.push(
        analyzeError(
          'MissingDependency',
          `Controller "${route.route}" ${className} declares "${dep.name}" as "${tag?.getName() ?? checker.typeToString(dep.tag)}", which no wrap above it and no Layer File provides`,
          dep.location,
        ),
      )
    }
    for (const method of methods)
      for (const t of membersOf(method.requires)) {
        const tag = t.getSymbol()
        if (isProvided(tag)) continue
        errors.push(
          analyzeError(
            'MissingDependency',
            `Controller "${route.route}" ${method.name} requires "${tag?.getName() ?? checker.typeToString(t)}", which no wrap above it and no Layer File provides`,
            method.location,
          ),
        )
      }
    methods.sort((a, b) => METHODS.indexOf(a.name) - METHODS.indexOf(b.name))
    controllers.push({
      ...route,
      file: path.relative(root, sf.fileName),
      kind: controllerClass ? 'class' : 'functions',
      declared: controllerClass?.declared ?? [],
      methods,
    })
  }
  return { controllers, errors, checker }
}
