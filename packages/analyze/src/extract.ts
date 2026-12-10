/**
 * packages/analyze/src/extract.ts
 *
 * The helpers the passes share: the tsconfig program, which library function a call resolves to, and reading
 * expressions through the TypeScript checker without importing or executing any of it.
 */

import * as path from 'node:path'
import ts from 'typescript'
import type { AnalyzeCode } from './model'

/** Which library function a call resolves to, e.g. `effect/Context#GenericTag`. */
export function libId(sym: ts.Symbol | undefined, checker: ts.TypeChecker): string | undefined {
  if (!sym) return undefined
  if (sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym)
  const file = sym.declarations?.[0]?.getSourceFile().fileName.replace(/\\/g, '/')
  if (!file) return undefined
  const own =
    /\/(?:packages|@sleekstack)\/(core|runtime|query|ui|router|start|model)\/(?:src|dist)\/(.+?)(?:\.d)?\.tsx?$/.exec(
      file,
    )
  if (own) return `${own[1]}/${own[2]}#${sym.name}`
  if (/\/effect\/dist\/dts\/Context\.d\.ts$/.test(file)) return `effect/Context#${sym.name}`
  if (/\/effect\/dist\/dts\/Data\.d\.ts$/.test(file)) return `effect/Data#${sym.name}`
  if (/\/effect\/dist\/dts\/Effect\.d\.ts$/.test(file)) return `effect/Effect#${sym.name}`
  if (/\/effect\/dist\/dts\/Layer\.d\.ts$/.test(file)) return `effect/Layer#${sym.name}`
  if (/\/effect\/dist\/dts\/Schema\.d\.ts$/.test(file)) return `effect/Schema#${sym.name}`
  if (/\/effect\/dist\/dts\/Stream\.d\.ts$/.test(file)) return `effect/Stream#${sym.name}`
  return undefined
}

/** A test file, by its project-relative path: under `__tests__/`, `test/` or `tests/`, or named `*.test.*` or `*.spec.*`. */
export const TEST_FILE = /(^|[\\/])(__tests__|tests?)[\\/]|\.(test|spec)\.[cm]?[jt]sx?$/

export const unwrap = (e: ts.Expression): ts.Expression => {
  while (
    ts.isParenthesizedExpression(e) ||
    ts.isAsExpression(e) ||
    ts.isSatisfiesExpression(e) ||
    ts.isNonNullExpression(e) ||
    ts.isTypeAssertionExpression(e)
  )
    e = e.expression
  return e
}

export class Unreadable extends Error {
  constructor(
    readonly node: ts.Node,
    message: string,
    readonly code: AnalyzeCode = 'Unresolvable',
  ) {
    super(message)
  }
}

/** The expressions a function body can return (nested functions excluded). */
export const bodyReturns = (fn: ts.FunctionLikeDeclaration): ts.Expression[] => {
  if (!fn.body) return []
  if (!ts.isBlock(fn.body)) return [fn.body]
  const out: ts.Expression[] = []
  const walk = (n: ts.Node): void => {
    if (ts.isFunctionLike(n)) return
    if (ts.isReturnStatement(n) && n.expression) out.push(n.expression)
    ts.forEachChild(n, walk)
  }
  fn.body.statements.forEach(walk)
  return out
}

/** The last program built and the stamp of the files it came from: one slot, as every program holds its checker. */
let lastProgram:
  | { configPath: string; stamp: string; value: { root: string; program: ts.Program; checker: ts.TypeChecker } }
  | undefined

/**
 * The tsconfig project at `project` as a program and checker; `root` is the tsconfig's directory. While the config and
 * its files are unchanged the passes that follow one another on a project share one program (the dev server's analyzer
 * and generator do); after a change the new program reuses the old one's unchanged files.
 */
export function programOf(project: string) {
  const configPath = path.resolve(project)
  const root = path.dirname(configPath)
  const read = ts.readConfigFile(configPath, ts.sys.readFile)
  if (read.error) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, '\n'))
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root, undefined, configPath)
  const stamp = [configPath, ...parsed.fileNames]
    .map((f) => `${f}:${ts.sys.getModifiedTime?.(f)?.getTime() ?? ''}`)
    .join('|')
  const last = lastProgram?.configPath === configPath ? lastProgram : undefined
  if (last?.stamp === stamp) return last.value
  const program = ts.createProgram({
    rootNames: parsed.fileNames,
    options: parsed.options,
    projectReferences: parsed.projectReferences,
    oldProgram: last?.value.program,
  })
  const value = { root, program, checker: program.getTypeChecker() }
  lastProgram = { configPath, stamp, value }
  return value
}
