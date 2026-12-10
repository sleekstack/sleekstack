/**
 * packages/cli/src/check.ts
 *
 * `sleekstack check`: a thin wrapper over `@sleekstack/analyze`. A project whose package.json lists `@sleekstack/ui`
 * runs the component pass (`components` under `--json`); the Controller, Layer File and RPC passes always run, and
 * so does the server-file pass (`ServerFileInClientGraph`). Each pass's errors appear under `--json` only when there
 * are any (`serverFileErrors`, `controllerErrors`, `layerFileErrors`, `rpcErrors`). Under `--json` stdout carries only
 * JSON. Each text error line `file:line CODE: message` is followed by indented `fix:` and `docs:` lines.
 * `sleekstack explain <CODE>` prints a code's rule, remedies and docs path.
 *
 * Exit codes (the only place they are defined):
 *   0  clean / explain printed
 *   1  violations found
 *   2  usage error, unknown command or code, nothing to check, or a crash (an exception inside `main`)
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  analyzeComponents,
  analyzeControllers,
  analyzeLayerFiles,
  analyzeRpc,
  analyzeServerFiles,
  ERROR_CODES,
  type AnalyzeCode,
  type AnalyzeError,
  type ComponentReport,
} from '@sleekstack/analyze'

const USAGE = 'Usage: sleekstack check [--project <tsconfig>] [--json]\n       sleekstack explain <CODE>'

interface Io {
  readonly cwd: string
  readonly out: (s: string) => void
  readonly err: (s: string) => void
}
const stdio: Io = {
  cwd: process.cwd(),
  out: (s) => process.stdout.write(s + '\n'),
  err: (s) => process.stderr.write(s + '\n'),
}

/** The nearest package.json at or above `dir`, parsed. */
function nearestPackage(dir: string): any {
  for (let d = dir; ; d = path.dirname(d)) {
    const pj = path.join(d, 'package.json')
    if (fs.existsSync(pj)) return JSON.parse(fs.readFileSync(pj, 'utf8'))
    if (path.dirname(d) === d) return undefined
  }
}

/** The `@sleekstack/ui` component pass, only when the nearest package.json lists `@sleekstack/ui`. */
function components(project: string): ComponentReport | undefined {
  const pkg = nearestPackage(path.dirname(project))
  const listed = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].some(
    (k) => pkg?.[k]?.['@sleekstack/ui'] !== undefined,
  )
  return listed ? analyzeComponents({ project }) : undefined
}

export function main(argv: readonly string[], io: Io = stdio): number {
  try {
    if (argv[0] === 'explain') {
      if (argv.length !== 2) return (io.err(USAGE), 2)
      const help = Object.hasOwn(ERROR_CODES, argv[1]!) ? ERROR_CODES[argv[1] as AnalyzeCode] : undefined
      if (!help)
        return (io.err(`Unknown code "${argv[1] ?? ''}". Known: ${Object.keys(ERROR_CODES).join(', ')}\n${USAGE}`), 2)
      io.out(`${argv[1]}: ${help.rule}\n${help.fix.map((f) => `  fix: ${f}`).join('\n')}\n  docs: ${help.docs}`)
      return 0
    }
    if (argv[0] !== 'check') return (io.err(USAGE), 2)
    let project = 'tsconfig.json'
    let json = false
    for (let i = 1; i < argv.length; i++) {
      const a = argv[i]
      if (a === '--json') json = true
      else if (a === '--project' && argv[i + 1]) project = argv[++i]!
      else return (io.err(`Unknown or incomplete argument "${a}"\n${USAGE}`), 2)
    }
    project = path.resolve(io.cwd, project)
    if (!fs.existsSync(project)) throw new Error(`No tsconfig at ${project}`)
    const ui = components(project)
    const controllers = analyzeControllers({ project })
    const layerFiles = analyzeLayerFiles({ project })
    const rpc = analyzeRpc({ project })
    if (
      !ui?.trees.length &&
      !controllers.controllers.length &&
      !layerFiles.layerFiles.length &&
      !rpc.services.length &&
      !controllers.errors.length &&
      !layerFiles.errors.length &&
      !rpc.errors.length
    )
      return (io.err(`Nothing to check: no mount tree, Controller, Layer File or RPC File found.\n${USAGE}`), 2)
    const passes = {
      componentErrors: ui?.errors ?? [],
      serverFileErrors: analyzeServerFiles({ project }).errors,
      controllerErrors: controllers.errors,
      layerFileErrors: layerFiles.errors,
      rpcErrors: rpc.errors,
    }
    const all = Object.values(passes).flat()
    const ok = all.length === 0
    const line = (e: AnalyzeError) =>
      `  ${e.file}:${e.line} ${e.code}: ${e.message}${e.fix.map((f) => `\n    fix: ${f}`).join('')}\n    docs: ${e.docs}`
    if (json) {
      const { componentErrors: _, ...rest } = passes
      io.out(
        JSON.stringify(
          {
            ok,
            ...(ui && { components: ui }),
            ...Object.fromEntries(Object.entries(rest).filter(([, errors]) => errors.length > 0)),
          },
          null,
          2,
        ),
      )
    } else all.forEach((e) => io.err(line(e)))
    return ok ? 0 : 1
  } catch (e) {
    io.err(`sleekstack check crashed: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`)
    return 2
  }
}
