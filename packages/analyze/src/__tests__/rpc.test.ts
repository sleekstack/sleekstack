import * as fs from 'node:fs'
import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeRpc, ERROR_CODES } from '../index'

const fixture = (name: string) => path.join(__dirname, 'fixtures', name)
const run = (name: string) => analyzeRpc({ project: path.join(fixture(name), 'tsconfig.json') })
const report = run('rpc')
const at = ({ file, line }: { readonly file: string; readonly line: number }) => `${file}:${line}`
const posix = (s: string) => s.split(path.sep).join('/')
const messageAt = (file: string, text: string) => {
  const line =
    fs
      .readFileSync(path.join(fixture('rpc'), file), 'utf8')
      .split('\n')
      .findIndex((l) => l.includes(text)) + 1
  return report.errors.filter((e) => posix(e.file) === file && e.line === line).map((e) => posix(e.message))
}

describe('analyzeRpc', () => {
  it.each(['rpc'])('%s: reports each diagnostic at its file:line, with its code docs', (name) => {
    const expected = (fs.readdirSync(fixture(name), { recursive: true }) as string[])
      .filter((f) => f.endsWith('.ts'))
      .flatMap((file) =>
        fs
          .readFileSync(path.join(fixture(name), file), 'utf8')
          .split('\n')
          .flatMap((l, i) => {
            const m = /\/\/ @error (\w+)/.exec(l)
            return m ? [`${m[1]} ${at({ file, line: i + 1 })}`] : []
          }),
      )
    const { errors } = run(name)
    expect(errors.map((e) => `${e.code} ${at(e)}`).sort()).toEqual(expected.sort())
    for (const e of errors) expect(e.docs).toBe(ERROR_CODES[e.code].docs)
  })

  it('reads each accepted form as a method, names a service by its file, skips options and values', () => {
    expect(report.services.map((s) => [s.name, posix(s.file), s.methods.map((m) => m.name)])).toEqual([
      ['Clock', 'server/clock.rpc.ts', ['now']],
      ['Notes', 'server/notes.rpc.ts', ['add', 'delete', 'get', 'list', 'rename', 'stepped', 'untyped']],
    ])
  })

  it('reads RPC input as written and the tagged errors', () => {
    const method = (service: string, name: string) =>
      report.services.find((s) => s.name === service && s.methods.length)!.methods.find((m) => m.name === name)!
    expect(method('Notes', 'add').schema.input).toEqual({ kind: 'ref', file: 'schemas.ts', name: 'Note' })
    expect(method('Notes', 'delete').schema.input).toEqual({ kind: 'number' })
    expect(method('Notes', 'get').schema.error.map((e) => e.name)).toEqual(['Missing'])
    expect(method('Notes', 'untyped').schema.success).toEqual({ kind: 'string' })
    expect(method('Notes', 'stepped').schema.success).toEqual({ kind: 'string' })
    expect(method('Notes', 'stepped').schema.error.map((e) => e.name)).toEqual(['Missing'])
    expect(report.checker.typeToString(method('Notes', 'stepped').requires)).toBe('Db')
  })

  it.each([
    [
      'server/clock.rpc.ts',
      'import',
      'Tag name "Clock" is used by Layer File "clock.layer.ts" and RPC File "server/clock.rpc.ts"',
    ],
    [
      'server/2fa.rpc.ts',
      'one',
      'RPC File "server/2fa.rpc.ts" names its service "2fa", which is not of the form [A-Za-z][A-Za-z0-9]*',
    ],
    [
      'server/notes.rpc.ts',
      'linked',
      'RPC method "Notes.linked" requires the generated "Notes"; a generated service cannot require another',
    ],
    [
      'server/notes.rpc.ts',
      'boom',
      'RPC method "Notes.boom" fails with "Boom" of the server-only "errors.rpc.ts"; declare the error class in a client-safe module: the generated client imports it, virtual:sleek/rpc -> errors.rpc.ts',
    ],
    [
      'server/notes.rpc.ts',
      'local =',
      'RPC method "Notes.local" fails with "Local" of the server-only "server/notes.rpc.ts"; declare the error class in a client-safe module: the generated client imports it, virtual:sleek/rpc -> server/notes.rpc.ts',
    ],
  ])('%s (%s): one diagnostic that names both sides', (file, text, expected) => {
    expect(messageAt(file, text)).toEqual([expected])
  })
})
