import * as fs from 'node:fs'
import * as path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { programOf } from '../extract'
import { analyzeServerFiles, ERROR_CODES } from '../index'
import { type MethodSignature, readSignature } from '../serverServices'
import { Unreadable } from '../typeSchema'

const dir = (name: string) => path.join(__dirname, 'fixtures', name)
const run = (name: string) => analyzeServerFiles({ project: path.join(dir(name), 'tsconfig.json') })
/** Every `// @error Code` marker in a fixture, as the error the pass must report on that line. */
const expected = (name: string) =>
  fs
    .readdirSync(dir(name))
    .filter((f) => f.endsWith('.ts'))
    .sort()
    .flatMap((file) =>
      fs
        .readFileSync(path.join(dir(name), file), 'utf8')
        .split('\n')
        .flatMap((l, i) => {
          const m = /\/\/ @error (\w+)/.exec(l)
          return m ? [{ code: m[1]!, file, line: i + 1 }] : []
        }),
    )

describe('analyzeServerFiles', () => {
  it('server-boundary: code and file:line', () => {
    const errors = run('server-boundary').errors
    expect(errors.map(({ code, file, line }) => ({ code, file, line }))).toEqual(expected('server-boundary'))
    for (const e of errors) expect(e.docs).toBe(ERROR_CODES[e.code].docs)
  })

  it('names the import chain of a server file reachable from the browser', () => {
    expect(run('server-boundary').errors.map((e) => e.message)).toEqual([
      'The server-only "direct.rpc.ts" is reachable from the browser: main.ts -> direct.rpc.ts',
      'The server-only "deep.rpc.ts" is reachable from the browser: main.ts -> page.ts -> deep.rpc.ts',
      'The server-only "lazy.rpc.ts" is reachable from the browser: main.ts -> page.ts -> lazy.rpc.ts',
    ])
  })

  it.each([
    [undefined, ['app/users/route.ts', 'app/_defaults.ts', 'modules/users/services/store.ts'], []],
    ['lib', ['lib/_defaults.ts', 'modules/users/services/store.ts'], []],
  ] as const)(
    "reports an RPC and Layer File, a reserved name (route.ts, _defaults.ts) only under the app directory (appDir %s) and a module's services/ file; virtual:sleek/rpc marks a browser entry, a test under test/ does not",
    (appDir, fromMain, reserved) => {
      const project = path.join(dir('server-boundary-kinds'), 'tsconfig.json')
      const chain = (entry: string) => (f: string) => [
        'ServerFileInClientGraph',
        `The server-only "${f}" is reachable from the browser: ${entry} -> ${f}`,
      ]
      expect(analyzeServerFiles({ project, appDir }).errors.map((e) => [e.code, e.message])).toEqual([
        ...fromMain.map(chain('main.ts')),
        ...['notes.rpc.ts', 'db.layer.ts', ...reserved].map(chain('rpc-page.ts')),
      ])
    },
  )

  it('is silent for type-only imports and server files only server code imports', () => {
    expect(run('server-boundary-clean').errors).toEqual([])
  })
})

describe('readSignature', () => {
  const { root, program, checker } = programOf(path.join(dir('rpc-schema-ref'), 'tsconfig.json'))
  const ctx = { program, checker, root, appDir: path.join(root, 'app'), modulesDir: path.join(root, 'modules') }
  const GET = program.getSourceFile(path.join(root, 'methods.ts'))!.statements.find(ts.isVariableStatement)!
    .declarationList.declarations[0]!.initializer as ts.ArrowFunction

  it('reads a method requiring a service', () => {
    const read = readSignature(ctx, GET, {}) as MethodSignature
    expect(checker.typeToString(read.requires)).toBe('Users')
    const object = (name: string, type: unknown) => ({ kind: 'object', properties: [{ name, optional: false, type }] })
    expect(read.schema).toEqual({
      input: object('params', object('id', { kind: 'string' })),
      success: { kind: 'ref', file: 'schemas.ts', name: 'User' },
      error: [],
    })
  })

  it('refuses, at the parameter, an input type the caller does not accept', () => {
    const refused = readSignature(ctx, GET, { input: () => 'takes no params' }) as Unreadable
    expect(refused).toBeInstanceOf(Unreadable)
    expect(refused.at).toBe(GET.parameters[0])
    expect(refused.why).toBe('takes no params')
  })
})
