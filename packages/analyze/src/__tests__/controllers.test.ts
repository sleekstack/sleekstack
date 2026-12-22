import * as fs from 'node:fs'
import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeControllers, controllerRoute, ERROR_CODES } from '../index'

const fixture = path.join(__dirname, 'fixtures', 'controllers')
const report = analyzeControllers({ project: path.join(fixture, 'tsconfig.json') })
const at = ({ file, line }: { readonly file: string; readonly line: number }) => `${file}:${line}`
/** Each `// @error Code` marker of the fixture `dir` as `Code file:line`. */
const markers = (dir: string) =>
  (fs.readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts'))
    .flatMap((file) =>
      fs
        .readFileSync(path.join(dir, file), 'utf8')
        .split('\n')
        .flatMap((l, i) => {
          const m = /\/\/ @error (\w+)/.exec(l)
          return m ? [`${m[1]} ${at({ file, line: i + 1 })}`] : []
        }),
    )

describe('controllerRoute', () => {
  const dir = path.join(path.sep, 'proj', 'app')
  const route = (file: string) => controllerRoute(dir, path.join(dir, file))

  it.each([
    ['route.ts', '/', '/'],
    ['users/[id]/route.ts', '/users/[id]', '/users/:id'],
    ['(admin)/stats/route.ts', '/(admin)/stats', '/stats'],
    ['files/[...path]/route.ts', '/files/[...path]', '/files/*path'],
  ])('%s is the route %s at %s', (file, name, pattern) => {
    expect(route(file)).toEqual({ route: name, pattern })
  })

  it('a file under a `_` folder is not a route', () => {
    expect(route('_lib/x/route.ts')).toBeUndefined()
  })

  it.each([
    ['../other/route.ts', 'it is outside the app directory'],
    ['users/x.controller.ts', 'a Controller file is named route.ts'],
    ['[...all]/x/route.ts', 'a [...splat] folder must be the last one'],
    ['docs/[[lang]]/route.ts', 'folder "[[lang]]" is neither a name'],
    ['a b/route.ts', 'folder "a b" is neither a name'],
  ])('%s throws naming the file', (file, why) => {
    expect(() => route(file)).toThrow(`sleekstack: invalid Controller file ${path.join(dir, file)}: ${why}`)
  })
})

describe('analyzeControllers', () => {
  it('reports each diagnostic at its file:line, with its code docs', () => {
    expect(report.errors.map((e) => `${e.code} ${at(e)}`).sort()).toEqual(markers(fixture).sort())
    for (const e of report.errors) expect(e.docs).toBe(ERROR_CODES[e.code].docs)
  })

  it('reads only attached descriptions from named and class methods', () => {
    const get = (kind: string) => report.controllers.find((c) => c.route === `/twin/${kind}/[id]`)!.methods[0]!
    expect(get('named').summary).toBe('The named-export form of `twin/class/[id]`.')
    expect(get('class').summary).toBe('Read <user> & `id` with {@link Request}.')
  })

  it.each(['/twin/class/[id]', '/twin/named/[id]'])('allows undocumented methods on %s', (route) => {
    const method = report.controllers.find((c) => c.route === route)!.methods.find((m) => m.name === 'DELETE')!
    expect(method.summary).toBeUndefined()
    expect(method.declaredErrors ?? []).toEqual([])
  })

  it('reads a clean Controller: string codecs on printed params and query, references kept, success when written', () => {
    const users = report.controllers.find((c) => c.route === '/users/[id]')!
    const prop = (name: string, type: unknown, optional = false) => ({ name, optional, type })
    const object = (...properties: unknown[]) => ({ kind: 'object', properties })
    const ref = (name: string) => ({ kind: 'ref', file: 'schemas.ts', name })
    expect(users.pattern).toBe('/users/:id')
    expect(users.methods.map((m) => [m.name, m.schema])).toEqual([
      [
        'GET',
        {
          input: object(
            prop('params', object(prop('id', { kind: 'number', codec: 'string' }))),
            prop('query', ref('Page')),
          ),
          success: ref('User'),
        },
      ],
      ['PUT', { input: object(prop('params', ref('Params')), prop('body', ref('User'))), success: undefined }],
      [
        'PATCH',
        {
          input: object(
            prop('params', object(prop('id', ref('Id')))),
            prop(
              'query',
              object(
                prop(
                  'dry',
                  { kind: 'union', members: [{ kind: 'undefined' }, { kind: 'boolean', codec: 'string' }] },
                  true,
                ),
                prop('ids', { kind: 'array', readonly: true, element: { kind: 'number', codec: 'string' } }),
              ),
            ),
          ),
          success: { kind: 'void' },
        },
      ],
    ])
    expect(report.controllers.find((c) => c.route === '/users')?.methods.map((m) => m.schema)).toEqual([
      { input: { kind: 'void' }, success: undefined },
    ])
  })

  it('a service a directory wrap discharges is provided only to the Controllers beneath it; a wrap result requires its own; a Layer File provides to all', () => {
    expect(report.errors.filter((e) => e.code === 'MissingDependency').map((e) => e.message)).toEqual([
      // Once for both Controllers beneath it; the inner wrap's `Viewer` comes from it.
      'The wrap of "app/audited/_defaults.ts" requires "Audit", which no wrap above it and no Layer File provides',
      // A declared Tag is provided as a method's `R` is: `/users/declared`'s wrap-provided `Viewer` is not reported.
      'Controller "/classes/declared" class Declared declares "audit" as "Audit", which no wrap above it and no Layer File provides',
      // A function declaration is listed first among a module's exports.
      'Controller "/missing" PUT requires "Audit", which no wrap above it and no Layer File provides',
      'Controller "/missing" GET requires "Audit", which no wrap above it and no Layer File provides',
      'Controller "/missing" POST requires "Viewer", which no wrap above it and no Layer File provides',
      // An inherited method requires what its definition's hooks do, reported at the hook.
      'Controller "/notes/[id]" DELETE requires "Audit", which no wrap above it and no Layer File provides',
      'Controller "/notes/tags/[id]" class declares "viewer" as "Viewer", which no wrap above it and no Layer File provides',
      'Controller "/notes/tags/[id]" DELETE requires "Audit", which no wrap above it and no Layer File provides',
    ])
  })

  it('reads inherited methods from defineActionSet: signatures, summaries and the object lookup', () => {
    const methods = (route: string) =>
      report.controllers
        .find((c) => c.route === route)!
        .methods.map((m) => [m.name, m.summary, report.checker.typeToString(m.requires)])
    expect(report.controllers.find((c) => c.route === '/notes')!.kind).toBe('class')
    expect(methods('/notes')).toEqual([
      ['GET', 'Every note on `page`.', 'never'],
      ['POST', 'Adds a note: 201.', 'ResponseStatus'],
    ])
    // `retrieve` and `destroy` look the note up first, so they need what `object` does.
    expect(methods('/notes/[id]')).toEqual([
      ['GET', 'One note.', 'Users'],
      ['DELETE', undefined, 'Users | Audit'],
    ])

    const [get, post] = report.controllers.find((c) => c.route === '/notes')!.methods
    expect(get!.schema.input).toEqual({
      kind: 'object',
      properties: [
        {
          name: 'query',
          optional: false,
          type: {
            kind: 'object',
            properties: [{ name: 'page', optional: false, type: { kind: 'number', codec: 'string' } }],
          },
        },
      ],
    })
    expect(post!.schema.success).toEqual({
      kind: 'object',
      properties: [
        {
          name: 'note',
          optional: false,
          type: {
            kind: 'object',
            properties: [
              { name: 'id', optional: false, type: { kind: 'number' } },
              { name: 'text', optional: false, type: { kind: 'string' } },
            ],
          },
        },
      ],
    })
    const detail = report.controllers.find((c) => c.route === '/notes/[id]')!.methods[0]!
    expect(detail.declaredErrors).toEqual([{ identity: 'schemas.ts#Missing', tag: 'UserMissing' }])
  })

  it('infers signatures and OpenAPI summaries from a shared Action Set class and prefers Controller overrides', () => {
    const get = (route: string) =>
      report.controllers.find((c) => c.route === route)?.methods.find((m) => m.name === 'GET')
    const object = (name: string, type: unknown) => ({ kind: 'object', properties: [{ name, optional: false, type }] })
    const number = { kind: 'number', codec: 'string' }
    const labels = object('labels', { kind: 'array', element: { kind: 'string' } })
    const list = get('/labels')
    expect(list).toMatchObject({
      summary: 'Labels on `page`.',
      schema: { input: object('query', object('page', number)), success: labels },
    })
    expect(report.checker.typeToString(list!.requires)).toBe('Users')
    expect(get('/labels/[id]')).toMatchObject({
      summary: 'One label.',
      schema: { input: object('params', object('id', number)), success: object('label', { kind: 'string' }) },
      declaredErrors: [{ identity: 'schemas.ts#Missing', tag: 'UserMissing' }],
    })
    const recent = get('/labels/recent')
    expect(recent).toMatchObject({
      summary: 'Recent labels.',
      schema: { input: { kind: 'object', properties: [] }, success: labels },
    })
    expect(report.checker.typeToString(recent!.requires)).toBe('never')
  })

  it('reads the summary of a list method inherited by an Action Set subclass', () => {
    const archived = report.controllers.find((c) => c.route === '/labels/archived')
    expect(archived?.methods.find((m) => m.name === 'GET')?.summary).toBe('Labels on `page`.')
  })

  it('reads inherited and class action signatures, summaries, errors and declared Tags', () => {
    const string = { kind: 'string' }
    const object = (name: string, type: unknown) => ({ kind: 'object', properties: [{ name, optional: false, type }] })
    const read = (suffix: string) => report.controllers.find((c) => c.route === `/notes/tags${suffix}`)
    expect(read('')).toMatchObject({
      kind: 'class',
      methods: [
        {
          name: 'GET',
          summary: 'Every tag.',
          schema: {
            input: { kind: 'object', properties: [] },
            success: object('tags', { kind: 'array', element: string }),
          },
        },
      ],
    })
    expect(read('/[id]')).toMatchObject({
      kind: 'class',
      declared: [{ name: 'users' }, { name: 'viewer' }],
      methods: [
        {
          name: 'GET',
          summary: 'One tag by ID.',
          declaredErrors: [{ identity: 'schemas.ts#Missing', tag: 'UserMissing' }],
          schema: {
            input: object('params', object('id', { kind: 'number', codec: 'string' })),
            success: object('tag', string),
          },
        },
        { name: 'DELETE' },
      ],
    })
  })

  it('reads a default-exported class Controller as the equivalent named-export one, with its declared Tags', () => {
    const read = (route: string) => report.controllers.find((c) => c.route === route)!
    const methods = (route: string) =>
      read(route).methods.map((m) => [m.name, m.schema, report.checker.typeToString(m.requires)])
    expect(read('/twin/class/[id]').kind).toBe('class')
    expect(read('/twin/named/[id]')).toMatchObject({ kind: 'functions', declared: [] })
    expect(methods('/twin/class/[id]')).toEqual(methods('/twin/named/[id]'))
    expect(methods('/twin/generator/[id]')).toEqual(methods('/twin/named/[id]'))
    expect(methods('/twin/class/[id]').map(([name]) => name)).toEqual(['GET', 'DELETE'])
    expect(
      read('/twin/class/[id]').declared.map((d) => [d.name, report.checker.typeToString(d.tag), d.location.line]),
    ).toEqual([['users', 'typeof Users', 7]])
  })

  it('does not generate a JSON success schema for a Response or a method that always fails', () => {
    const methods = report.controllers.find((c) => c.route === '/classes/no-gen')!.methods
    expect(methods.map((m) => [m.name, m.schema.success])).toEqual([
      ['HEAD', undefined],
      ['OPTIONS', undefined],
    ])
    expect(methods[1]!.declaredErrors).toEqual([{ identity: 'schemas.ts#Missing', tag: 'UserMissing' }])
  })

  it.each([
    [
      'classes/no-method/route.ts',
      3,
      'Controller "/classes/no-method" default-exports a class with no HTTP-named generator method; name a method GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
    ],
    [
      'classes/not-generator/route.ts',
      5,
      'Controller "/classes/not-generator" GET is not a generator method of the class; write `*GET(input: { ... }): Gen<A, E, R> { ... }`',
    ],
    [
      'classes/no-gen/route.ts',
      7,
      'Controller "/classes/no-gen" GET does not return a written `Gen<A, E, R>`; write the return type `Gen<A, E, R>` imported from `@sleekstack/start`',
    ],
    [
      // A local alias of the whole `Gen` is refused.
      'classes/no-gen/route.ts',
      8,
      'Controller "/classes/no-gen" POST does not return a written `Gen<A, E, R>`; write the return type `Gen<A, E, R>` imported from `@sleekstack/start`',
    ],
    [
      'classes/indirect/route.ts',
      5,
      'Controller "/classes/indirect" default-exports a class that does not extend `Controller(...)` of @sleekstack/start directly; write `export default class extends Controller({ ... }) { ... }`',
    ],
    [
      'classes/two-forms/route.ts',
      8,
      'Controller "/classes/two-forms" exports "POST" beside its default class; a file is one form, so make it a generator method of the class',
    ],
    [
      'near-miss/route.ts',
      3,
      'Controller "/near-miss" exports "get", which is not served; a method is a named export GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
    ],
    [
      'bad-input/route.ts',
      4,
      'Controller "/bad-input" POST takes the unknown input key "foo"; the input is `{ params?, query?, body? }`',
    ],
    [
      'bad-input/route.ts',
      5,
      'Controller "/bad-input" GET takes a `body`, which GET cannot have; only POST, PUT, PATCH and DELETE do',
    ],
    [
      'bad-input/route.ts',
      6,
      'Controller "/bad-input" PUT reads its whole input from a Schema reference; reference a Schema for params, query or body',
    ],
    [
      'bad-input/route.ts',
      9,
      'Controller "/bad-input" OPTIONS reads query.n as `object`; query is an object of strings or arrays of strings',
    ],
    ['items/[id]/route.ts', 4, 'Controller "/items/[id]" GET declares params "uid", but its path /items/:id has "id"'],
    [
      'items/[id]/route.ts',
      6,
      'Controller "/items/[id]" DELETE declares params none, but its path /items/:id has "id"',
    ],
    [
      'items/[id]/route.ts',
      7,
      'Controller "/items/[id]" PUT reads params.id from the Schema "Count" of "schemas.ts", which does not encode to strings',
    ],
    [
      'items/[id]/route.ts',
      8,
      'Controller "/items/[id]" POST reads params from the Schema "Nested" of "schemas.ts", which does not encode to an object of strings',
    ],
  ])('%s:%i says what is wrong', (file, line, message) => {
    const found = report.errors.find((e) => e.file === path.join('app', file) && e.line === line)
    expect(found?.message).toBe(message)
  })
})
