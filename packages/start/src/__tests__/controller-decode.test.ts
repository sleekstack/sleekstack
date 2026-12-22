import { absoluteUrl, NotFound as RouteNotFound, notFound, redirect } from '@sleekstack/router'
import { Effect, Schema, SchemaTransformation } from 'effect'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type ControllerEntry,
  type ControllerMethodEntry,
  type DiscoveredApp,
  ResponseStatus,
  start,
  statusOf,
  type Wrap,
} from '../index'

class Gone extends Schema.TaggedError<Gone>()('Gone', {}, { httpApiStatus: 410 }) {}
class Plain extends Schema.TaggedError<Plain>()('Plain', {}) {}

// One `start` for the file: each call reconfigures the process-wide runtime.

const entry = (
  pattern: string,
  methods: ControllerEntry['methods'],
  options: ControllerEntry['options'] = [],
): ControllerEntry => ({ route: pattern, pattern, methods, options })

// The string codecs `printSchema` (`@sleekstack/ui-vite`) gives a printed `number` and `boolean` path or query value.
const NumberCodec = Schema.String.check(Schema.isPattern(/^-?\d+(\.\d+)?$/)).pipe(
  Schema.decodeTo(Schema.Finite, SchemaTransformation.numberFromString),
)
const BooleanCodec = Schema.Literals(['true', 'false']).pipe(
  Schema.decodeTo(
    Schema.Boolean,
    SchemaTransformation.transform({ decode: (s) => s === 'true', encode: (b) => (b ? 'true' : 'false') }),
  ),
)

const Title = Schema.Struct({ title: Schema.String })
const echoInput: ControllerMethodEntry['run'] = (input) => Effect.succeed(input)
const post = (method: Partial<ControllerMethodEntry> = {}): ControllerMethodEntry => ({
  body: Title,
  run: ({ body }) => Effect.succeed(body),
  ...method,
})

// `ResponseStatus.set(n)` from the path's `n`, then `value`.
const answer = (value: () => unknown): ControllerMethodEntry => ({
  params: Schema.Struct({ n: NumberCodec }),
  run: ({ params }) => Effect.as(ResponseStatus.set(params.n), value()),
})

const log: string[] = []
const mark =
  (name: string): Wrap =>
  (next) =>
    Effect.andThen(
      Effect.sync(() => log.push(name)),
      next,
    )
// Maps a decode failure to 422; lets every other failure through.
const unprocessable: Wrap = (next) =>
  Effect.catchIf(next, Schema.isSchemaError, () => Effect.succeed(new Response(null, { status: 422 })))

const Tags = Schema.Array(Schema.String)
class Search extends Schema.Class<Search>('Search')({ tag: Tags }) {}
/** A Controller at `/query/<name>` echoing its `query`, decoded through `schema`. */
const queryEntry = (name: string, schema: ControllerMethodEntry['query']) =>
  entry(`/query/${name}`, { GET: { query: schema, run: echoInput } })

const discovered: { app: DiscoveredApp } = {
  app: {
    controllers: [
      entry('/users/:id', {
        GET: {
          params: Schema.Struct({ id: NumberCodec }),
          query: Schema.Struct({
            tag: Schema.optional(Schema.Array(Schema.String)),
            page: Schema.optional(NumberCodec),
            draft: Schema.optional(BooleanCodec),
          }),
          run: echoInput,
        },
      }),
      entry('/docs/:slug?', {
        GET: { params: Schema.Struct({ slug: Schema.optional(Schema.String) }), run: echoInput },
      }),
      entry('/files/*path', { GET: { params: Schema.Struct({ path: Schema.String }), run: echoInput } }),
      entry('/echo', { POST: post() }),
      entry('/posts', {
        POST: post({ success: Title, run: ({ body }) => Effect.succeed({ ...body, secret: 'not sent' }) }),
      }),
      entry('/value/:n', { GET: answer(() => ({ ok: true })) }),
      entry('/undefined/:n', { GET: answer(() => undefined) }),
      entry('/void', { GET: { run: () => Effect.void } }),
      entry('/null', { GET: { run: () => Effect.succeed(null) } }),
      entry('/response', {
        GET: { run: () => Effect.as(ResponseStatus.set(201), new Response('raw', { status: 202 })) },
      }),
      entry('/absolute', { GET: { run: () => absoluteUrl('/sitemap.xml') } }),
      entry('/gone', { GET: { run: () => Effect.fail(new Gone()) } }),
      entry('/plain', { GET: { run: () => Effect.fail(new Plain()) } }),
      entry('/bad-encode', {
        GET: { success: Schema.Struct({ n: Schema.Number }), run: () => Effect.succeed({ n: 'not a number' }) },
      }),
      entry(
        '/wrapped/:n',
        {
          GET: {
            params: Schema.Struct({ n: NumberCodec }),
            run: ({ params }) =>
              params.n === 302
                ? redirect('/login')
                : params.n === 404
                  ? notFound()
                  : Effect.sync(() => void log.push('method')),
          },
        },
        [
          { file: '_defaults.ts', wrap: mark('outer') },
          { file: 'wrapped/_defaults.ts', wrap: unprocessable },
          { file: 'app/wrapped/[n]/route.ts', wrap: mark('own') },
        ],
      ),
      queryEntry('struct', Schema.Struct({ tag: Tags, q: Schema.optional(Schema.String) })),
      queryEntry('record', Schema.Record(Schema.String, Tags)),
      queryEntry(
        'union',
        Schema.Union([
          Schema.Struct({ kind: Schema.Literal('a'), tag: Tags }),
          Schema.Struct({ kind: Schema.Literal('b') }),
        ]),
      ),
      queryEntry('class', Search),
      queryEntry(
        'suspend',
        Schema.suspend(() => Schema.Struct({ tag: Schema.suspend(() => Tags) })),
      ),
      queryEntry('filter', Schema.Struct({ tag: Tags }).pipe(Schema.check(Schema.makeFilter((q) => q.tag.length > 0)))),
    ],
  },
}
// Read when `start` loads the app, on its first request.
vi.mock('../discovered', () => ({
  get default() {
    return discovered.app
  },
}))

const server = start()

const call = (path: string, init: RequestInit = {}) => server.fetch(new Request(`http://x.test${path}`, init))
const json = (path: string, body: BodyInit, headers: HeadersInit = { 'content-type': 'application/json' }) =>
  call(path, { method: 'POST', headers, body })
const read = async (res: Response) => [res.status, await res.text()]
const title = (length: number) => JSON.stringify({ title: 'x'.repeat(length - '{"title":""}'.length) })
const issue = (path: ReadonlyArray<string>, message: string) => ({ _tag: 'DecodeError', issues: [{ path, message }] })

let logged: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  log.length = 0
  logged.mockRestore()
})

describe('Controller decode', () => {
  it.each([
    ['/users/7', { params: { id: 7 }, query: {} }],
    [
      '/users/7?tag=a&tag=b&page=2&page=3&draft=true',
      { params: { id: 7 }, query: { tag: ['a', 'b'], page: 3, draft: true } },
    ],
    ['/users/-1.5?tag=a&draft=false&other=1', { params: { id: -1.5 }, query: { tag: ['a'], draft: false } }],
    ['/docs', { params: {} }],
    ['/docs/a%20b', { params: { slug: 'a b' } }],
    ['/files/a/b%2Fc/d', { params: { path: 'a/b/c/d' } }],
  ])('GET %s decodes to %j', async (path, input) => {
    const res = await call(path)
    expect([res.status, await res.json()]).toEqual([200, input])
  })

  it.each([
    ['struct?tag=a&tag=b&q=x&q=y', { tag: ['a', 'b'], q: 'y' }],
    ['struct?tag=a', { tag: ['a'] }],
    ['record?tag=a&tag=b&x=c', { tag: ['a', 'b'], x: ['c'] }],
    ['union?kind=a&tag=a&tag=b', { kind: 'a', tag: ['a', 'b'] }],
    ['union?kind=b&kind=b', { kind: 'b' }],
    ['class?tag=a&tag=b', { tag: ['a', 'b'] }],
    ['suspend?tag=a&tag=b', { tag: ['a', 'b'] }],
    ['filter?tag=a&tag=b', { tag: ['a', 'b'] }],
  ])('GET /query/%s collects a repeated key exactly when its encoded type is an array: %j', async (path, query) => {
    const res = await call(`/query/${path}`)
    expect([res.status, await res.json()]).toEqual([200, { query }])
  })

  it.each([
    ['/users/x', ['params.id']],
    ['/users/1e3', ['params.id']],
    ['/users/x?draft=1&page=0x1', ['params.id', 'query.page', 'query.draft']],
  ])('GET %s fails decode with every issue: an unhandled 400 DecodeError at %j', async (path, paths) => {
    const res = await call(path)
    const body: { _tag: string; issues: Array<{ path: string[] }> } = await res.json()
    const at = new Set(body.issues.map((i) => i.path.join('.')))
    expect([res.status, body._tag, [...at]]).toEqual([400, 'DecodeError', paths])
  })

  it.each([
    ['application/json; charset=utf-8', '{"title":"a","extra":1}', 200, { title: 'a' }],
    ['APPLICATION/JSON', '{"title":"a"}', 200, { title: 'a' }],
    [null, '{"title":"a"}', 415, ''],
    ['text/plain', '{"title":"a"}', 415, ''],
    ['application/x-www-form-urlencoded', 'title=a', 415, ''],
    ['application/json', '{not json', 400, issue(['body'], 'is not valid JSON')],
    ['application/json', '', 400, issue(['body'], 'Missing key')],
    ['application/json', '{}', 400, issue(['body', 'title'], 'Missing key')],
  ])('POST with content type %j and body %j answers %i', async (type, body, status, out) => {
    const res = await json('/echo', body, type ? { 'content-type': type } : {})
    const text = await res.text()
    expect([res.status, text && JSON.parse(text)]).toEqual([status, out])
  })

  it('a body over 1 MiB is 413, by its declared length or by the bytes streamed; one just under is read', async () => {
    const MiB = 1024 * 1024
    const declared = await json('/echo', '{}', {
      'content-type': 'application/json',
      'content-length': String(2 * MiB),
    })
    const streamed = await call('/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: new Blob([title(MiB + 1)]).stream(),
      duplex: 'half',
    } as RequestInit)
    const under = await json('/echo', title(MiB - 100))
    expect([declared.status, streamed.status, under.status]).toEqual([413, 413, 200])
  })
})

describe('Controller encode', () => {
  it.each([
    ['/value/200', 200, '{"ok":true}'],
    ['/value/201', 201, '{"ok":true}'],
    ['/value/404', 404, '{"ok":true}'],
    ['/value/204', 204, ''],
    ['/value/205', 205, ''],
    ['/value/304', 304, ''],
    ['/undefined/200', 200, ''],
    ['/undefined/201', 201, ''],
    ['/void', 204, ''],
    ['/null', 200, 'null'],
    ['/response', 202, 'raw'],
  ])('GET %s answers %i with body %j', async (path, status, body) => {
    expect(await read(await call(path))).toEqual([status, body])
  })

  it('a written success Schema encodes the value: fields outside it are not sent', async () => {
    expect(await read(await json('/posts', '{"title":"a"}'))).toEqual([200, '{"title":"a"}'])
  })

  it('a Controller builds absolute URLs on the site origin', async () => {
    expect(await read(await call('/absolute'))).toEqual([200, '"http://x.test/sitemap.xml"'])
  })

  it('an unhandled failure answers its declared status, empty; one without a status stays a 500', async () => {
    expect([await read(await call('/gone')), await read(await call('/plain'))]).toEqual([
      [410, ''],
      [500, ''],
    ])
    expect([
      statusOf(new Gone()),
      statusOf(Gone),
      statusOf(new RouteNotFound()),
      statusOf(new Plain()),
      statusOf('x'),
      statusOf(null),
    ]).toEqual([410, 410, 404, undefined, undefined, undefined])
  })

  it('an encode failure is a defect: logged, and an empty 500', async () => {
    expect(await read(await call('/bad-encode'))).toEqual([500, ''])
    expect(logged.mock.calls.flat().map(String).join()).toContain('Expected number')
  })
})

describe('Controller wrap', () => {
  it('wraps compose outer first around decode, method and encode', async () => {
    expect(await read(await call('/wrapped/1'))).toEqual([204, ''])
    expect(log).toEqual(['outer', 'own', 'method'])
  })

  it('a decode failure reaches wrap', async () => {
    expect((await call('/wrapped/x')).status).toBe(422)
    expect(log).toEqual(['outer', 'own'])
  })

  it.each([
    ['/wrapped/302', 302, '/login'],
    ['/wrapped/404', 404, null],
  ])('a Redirect or NotFound wrap lets through answers as control flow: %s is %i', async (path, status, location) => {
    const res = await call(path)
    expect([res.status, res.headers.get('location'), logged.mock.calls]).toEqual([status, location, []])
  })
})
