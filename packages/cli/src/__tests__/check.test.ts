import { spawnSync } from 'node:child_process'
import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import { main } from '../check'

const fixture = (name: string) => path.join(__dirname, 'fixtures', name)
const run = (cwd: string, ...args: string[]) => {
  let out = ''
  let err = ''
  const code = main(['check', ...args], { cwd, out: (s) => (out += s), err: (s) => (err += s) })
  return { code, out, err }
}

describe('sleekstack check', () => {
  it('nothing to check exits 2 with usage', () => {
    const r = run(fixture('none'))
    expect(r.code).toBe(2)
    expect(r.err).toContain('Nothing to check: no mount tree, Controller, Layer File or RPC File found.\nUsage:')
  })

  it('ui project: a component error exits 1 with file:line code; a clean ui-only project exits 0', () => {
    const bad = run(fixture('ui/bad'))
    expect(bad.code).toBe(1)
    expect(bad.err).toMatch(/app\.ts:9 MissingDependency: [^\n]*\n(    fix: [^\n]+\n)+    docs: \/docs\/errors#/)
    const clean = run(fixture('ui/clean'), '--json')
    expect(clean.code).toBe(0)
    expect(JSON.parse(clean.out).components.trees).toHaveLength(1)
  })

  it('non-ui project: --json carries no components key', () => {
    expect(JSON.parse(run(fixture('rpc'), '--json').out)).not.toHaveProperty('components')
  })

  it('a server file reachable from the browser exits 1 as ServerFileInClientGraph, text and --json', () => {
    const text = run(fixture('server-boundary'))
    expect(text.code).toBe(1)
    expect(text.err).toMatch(
      /main\.ts:2 ServerFileInClientGraph: [^\n]*main\.ts -> server\/profiles\.rpc\.ts\n    fix: /,
    )
    const json = run(fixture('server-boundary'), '--json')
    expect(json.code).toBe(1)
    expect(JSON.parse(json.out).serverFileErrors.map((e: { code: string; line: number }) => [e.code, e.line])).toEqual([
      ['ServerFileInClientGraph', 2],
    ])
    expect(JSON.parse(run(fixture('layer-files/clean'), '--json').out)).not.toHaveProperty('serverFileErrors')
  })

  it('a server-only app: its Controllers are roots, a service nobody provides is MissingDependency, one a Layer File provides is not', () => {
    const text = run(fixture('controllers'))
    expect(text.code).toBe(1)
    expect(text.err).toMatch(
      /server\/routes\/index\.controller\.ts:7 MissingDependency: Controller "index" GET requires "Db", [^\n]*\n {4}fix: /,
    )
    const json = JSON.parse(run(fixture('controllers'), '--json').out)
    expect(json.controllerErrors.map((e: { code: string; line: number }) => [e.code, e.line])).toEqual([
      ['MissingDependency', 7],
    ])
    expect(JSON.parse(run(fixture('layer-files/clean'), '--json').out)).not.toHaveProperty('controllerErrors')
  })

  it('an app of only Layer Files and a start() with no options: they are roots, and their errors exit 1', () => {
    const clean = run(fixture('layer-files/clean'), '--json')
    expect(clean.code).toBe(0)
    expect(JSON.parse(clean.out)).not.toHaveProperty('layerFileErrors')
    const text = run(fixture('layer-files/bad'))
    expect(text.code).toBe(1)
    expect(text.err).toMatch(
      /server\/db\.layer\.ts:4 MissingDependency: Layer File "server\/db\.layer\.ts" requires "Config", [^\n]*\n {4}fix: /,
    )
    const json = JSON.parse(run(fixture('layer-files/bad'), '--json').out)
    expect(json.layerFileErrors.map((e: { code: string; line: number }) => [e.code, e.line])).toEqual([
      ['MissingDependency', 4],
    ])
  })

  it('an app of only RPC Files: they are roots, and their errors exit 1', () => {
    const text = run(fixture('rpc'))
    expect(text.code).toBe(1)
    expect(text.err).toMatch(/server\/notes\.rpc\.ts:4 RpcMethodShape: [^\n]*\n {4}fix: /)
    const json = JSON.parse(run(fixture('rpc'), '--json').out)
    expect(json.rpcErrors.map((e: { code: string; line: number }) => [e.code, e.line])).toEqual([['RpcMethodShape', 4]])
    expect(JSON.parse(run(fixture('layer-files/clean'), '--json').out)).not.toHaveProperty('rpcErrors')
  })

  it('a crash exits 2', () => {
    const r = run(fixture('none'), '--project', 'missing.json', '--json')
    expect([r.code, r.out]).toEqual([2, ''])
    expect(r.err).toMatch(/crashed/)
  })

  it.each([
    [['--version'], 0, /^0\.0\.1/],
    [['help'], 0, /Usage: sleekstack <command>/],
    [['bogus'], 2, /Usage: sleekstack <command>/],
    [['explain', 'LayerFileCycle'], 0, /^LayerFileCycle: /],
  ])('bin %j keeps the informational commands', (args, status, out) => {
    const r = spawnSync(process.execPath, [path.join(__dirname, '../../bin/cli.js'), ...args], { encoding: 'utf8' })
    expect(r.status).toBe(status)
    expect(r.stdout).toMatch(out)
  })
})

describe('sleekstack explain', () => {
  const explain = (...args: string[]) => {
    let out = ''
    let err = ''
    const code = main(['explain', ...args], { cwd: '.', out: (s) => (out += s), err: (s) => (err += s) })
    return { code, out, err }
  }

  it('prints the rule, remedies and docs path of a code', () => {
    const r = explain('MissingDependency')
    expect(r.code).toBe(0)
    expect(r.out).toMatch(/^MissingDependency: .+\n(  fix: .+\n)+  docs: \/docs\/errors#dependency-errors$/)
  })

  it.each([
    [['Nope'], /^Unknown code "Nope"[\s\S]*Usage:/],
    [['toString'], /^Unknown code "toString"/],
    [[], /^Usage:/],
    [['MissingDependency', 'extra'], /^Usage:/],
  ])('%j exits 2', (args, err) => {
    const r = explain(...args)
    expect([r.code, r.out]).toEqual([2, ''])
    expect(r.err).toMatch(err)
  })
})
