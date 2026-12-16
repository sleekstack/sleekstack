import * as fs from 'node:fs'
import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeControllers, analyzeRpc, ERROR_CODES } from '../index'

const dir = (name: string) => path.join(__dirname, 'fixtures', name)
const run = (name: string) => analyzeRpc({ project: path.join(dir(name), 'tsconfig.json') })

const str = { kind: 'string' } as const
const num = { kind: 'number' } as const
const bool = { kind: 'boolean' } as const
const voidT = { kind: 'void' } as const
const prop = (name: string, type: unknown, optional = false) => ({ name, optional, type })
const nameField = prop('name', str)
const io = (input: unknown, success: unknown = voidT) => ({ input, success, error: [] })

it('reads tagged Schema identities through mixed aliases in written Effect and Gen errors only', () => {
  const { controllers, errors } = analyzeControllers({ project: path.join(dir('controllers'), 'tsconfig.json') })
  expect(errors.filter((e) => e.file.includes('twin/'))).toEqual([])
  for (const kind of ['named', 'class']) {
    const methods = controllers.find((c) => c.route === `/twin/${kind}/[id]`)!.methods
    expect(methods[0]!.declaredErrors).toEqual([{ identity: 'schemas.ts#Missing', tag: 'UserMissing' }])
    expect(methods[1]!.declaredErrors ?? []).toEqual([])
  }
})

describe('Type to Schema', () => {
  const kinds = run('rpc-types')
  const schemas = new Map(kinds.services[0]!.methods.map((m) => [m.name, m.schema]))

  it('reads the fixture without errors', () => expect(kinds.errors).toEqual([]))

  // Union members come in the checker's order.
  it.each<[string, unknown]>([
    [
      'primitives',
      io({
        kind: 'object',
        properties: [
          prop('s', str),
          prop('n', num),
          prop('b', bool),
          prop('z', { kind: 'null' }),
          prop('u', { kind: 'undefined' }),
        ],
      }),
    ],
    [
      'literals',
      io(
        {
          kind: 'union',
          members: [
            { kind: 'literal', value: true },
            { kind: 'literal', value: 'a' },
            { kind: 'literal', value: 1 },
          ],
        },
        { kind: 'undefined' },
      ),
    ],
    ['unions', io({ kind: 'union', members: [{ kind: 'null' }, str, num, bool] })],
    ['arrays', io({ kind: 'array', readonly: true, element: num }, { kind: 'array', readonly: false, element: str })],
    [
      'optional',
      io({
        kind: 'object',
        properties: [prop('name', { kind: 'union', members: [{ kind: 'undefined' }, str] }, true)],
      }),
    ],
    [
      'nested',
      io(
        { kind: 'object', properties: [nameField, prop('tags', { kind: 'array', readonly: true, element: str })] },
        { kind: 'object', properties: [prop('owner', { kind: 'object', properties: [nameField] })] },
      ),
    ],
    ['voidInput', io(voidT)],
    [
      'errors',
      {
        input: voidT,
        success: voidT,
        error: [
          {
            kind: 'taggedError',
            name: 'NameTaken',
            file: 'errors.ts',
            fields: [nameField, prop('at', { kind: 'union', members: [{ kind: 'undefined' }, num] }, true)],
          },
          { kind: 'taggedError', name: 'Missing', file: 'errors.ts', fields: [] },
        ],
      },
    ],
    [
      'schemaErrors',
      {
        input: voidT,
        success: voidT,
        error: [
          { kind: 'taggedError', name: 'Invalid', file: 'errors.ts', fields: [], schema: true },
          { kind: 'taggedError', name: 'Gone', file: 'errors.ts', fields: [], schema: true },
        ],
      },
    ],
    // A package's compiled class: imported from the .js beside its .d.ts.
    [
      'compiledErrors',
      {
        input: voidT,
        success: voidT,
        error: [{ kind: 'taggedError', name: 'Limited', file: 'compiled.js', fields: [], schema: true }],
      },
    ],
    [
      'records',
      io(
        { kind: 'record', readonly: false, value: { kind: 'array', readonly: true, element: str } },
        { kind: 'record', readonly: false, value: num },
      ),
    ],
  ])('%s', (name, expected) => {
    expect(schemas.get(name)).toEqual(expected)
  })

  it('is JSON-serializable', () => {
    const all = [...schemas.values()]
    expect(JSON.parse(JSON.stringify(all))).toEqual(all)
  })
})

describe('Schema references', () => {
  const refs = run('rpc-schema-ref')
  const schemas = new Map(refs.services[0]!.methods.map((m) => [m.name, m.schema]))
  const ref = (file: string, name: string) => ({ kind: 'ref', file, name })
  const user = ref('schemas.ts', 'User')
  const name = ref('schemas.ts', 'Name')

  it('reads the fixture without errors', () => expect(refs.errors).toEqual([]))

  it.each<[string, unknown]>([
    ['inline', io(user, name)],
    ['alias', io(user, { kind: 'object', properties: [prop('owner', user)] })],
    [
      'nested',
      io({
        kind: 'object',
        properties: [
          prop('names', { kind: 'array', readonly: true, element: name }),
          prop('tags', { kind: 'array', readonly: true, element: name }, true),
          prop('pick', { kind: 'union', members: [ref('choice.ts', 'default'), { kind: 'null' }] }),
        ],
      }),
    ],
    // Schemas of `unknown` and `never` are Schemas all the same.
    ['anything', io(ref('schemas.ts', 'Anything'), ref('schemas.ts', 'Nothing'))],
    // An imported `type A = typeof X.Type`, and `typeof X.Type` written in place.
    ['typed', io(user, { kind: 'array', readonly: true, element: name })],
  ])('%s', (method, expected) => expect(schemas.get(method)).toEqual(expected))

  it('refuses a reference it cannot use, at its line, naming why', () => {
    const lines = fs.readFileSync(path.join(dir('rpc-schema-ref-bad'), 'server/bad.rpc.ts'), 'utf8').split('\n')
    const lineOf = (text: string) => lines.findIndex((l) => l.includes(text)) + 1
    const method = (m: string, why: string) => [
      'RpcMethodShape',
      lineOf(`function ${m}(`),
      `RPC method "Bad.${m}" ${why}`,
    ]
    const from = (at: string, x: string, why: string) => `reads ${at} from a Schema reference to "${x}"${why}`
    expect(run('rpc-schema-ref-bad').errors.map((e) => [e.code, e.line, e.message])).toEqual([
      method('typeOnly', from('input', 'Hidden', ', which "schemas.ts" does not export as a value')),
      [
        'ServerFileInClientGraph',
        lineOf('function serverOnly('),
        `RPC method "Bad.serverOnly" ${from('input', 'Secret', ' of the server-only "secret.rpc.ts"; reference a Schema of a client-safe module')}: the generated client imports it, virtual:sleek/rpc -> secret.rpc.ts`,
      ],
      method('declared', from('input', 'Declared', ', which is only declared and has no value at run time')),
      method('notSchema', from('success', 'NotSchema', ', which is not a Schema')),
      method(
        'qualified',
        'reads input from a Schema reference that is not `Schema.Schema.Type<typeof X>` with `X` a name',
      ),
      // Each use is checked on its own: `twice` reads `direct`, then refuses `wrapped`. A generic interface's
      // property is refused where it is written.
      ...['generic', 'boxed', 'interfaced', 'twice'].map((m) => [
        'RpcMethodShape',
        lineOf(m === 'interfaced' ? 'readonly value: Body //' : `function ${m}(`),
        `RPC method "Bad.${m}" has a Schema reference where the reader cannot follow it; write it inline or through a type alias of this file without type parameters, as a property, an array element or a union member`,
      ]),
    ])
  })
})

describe('ServerServiceTypeNotSerializable', () => {
  const r = run('rpc-not-serializable')
  const lines = fs.readFileSync(path.join(dir('rpc-not-serializable'), 'server/bad.rpc.ts'), 'utf8').split('\n')
  const lineOf = (method: string) => lines.findIndex((l) => l.includes(`function ${method}(`)) + 1

  it('drops every unserializable method', () => expect(r.services[0]!.methods).toEqual([]))

  it.each([
    ['date', 'input.when', 'Date'],
    ['map', 'success', 'Map<string, number>'],
    ['set', 'input.ids', 'Set<string>'],
    ['instance', 'input', 'Point'],
    ['fn', 'input.cb', '() => void'],
    ['big', 'input', 'bigint'],
    ['sym', 'success.s', 'symbol'],
    ['unknown', 'input', 'unknown'],
    ['any', 'input.v', 'any'],
    ['recursive', 'input.children[]', 'Tree'],
    ['plainError', 'error', 'Plain'],
    ['taggedSuccess', 'success', 'Oops'],
    ['holes', 'input', 'readonly (string | undefined)[]'],
    ['brand', 'input', 'string & { readonly brand: "Id"; }'],
    ['numberKey', 'input', '{ readonly [n: number]: string; }'],
    ['templateKey', 'input', 'Record<`x-${string}`, string>'],
    ['twoIndexes', 'input', '{ readonly [k: string]: string; readonly [n: number]: string; }'],
    ['recordValue', 'success.at[string]', 'Date'],
  ])('%s: file:line and the member path', (method, member, text) => {
    const e = r.errors.find((x) => x.message.startsWith(`RPC method "Bad.${method}":`))
    expect(e).toMatchObject({
      code: 'ServerServiceTypeNotSerializable',
      file: path.join('server', 'bad.rpc.ts'),
      line: lineOf(method),
    })
    expect(e!.message).toContain(`: ${member} has type "${text}"`)
    expect(e!.docs).toBe(ERROR_CODES.ServerServiceTypeNotSerializable.docs)
  })

  it('reports one error per method and nothing else', () =>
    expect(r.errors.map((e) => e.code)).toEqual(Array(18).fill('ServerServiceTypeNotSerializable')))
})
