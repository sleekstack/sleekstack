import { Effect, Schema } from 'effect'
import { describe, expect, it, vi } from 'vitest'
import type { ControllerEntry } from '../app'
import { openApiOf, openApiSend, openApiViewer, type OpenApiOptions } from '../openapi'
import { Dispatch, Request } from '../services'

vi.mock('../discovered', () => ({
  get default() {
    return { controllers: discovered }
  },
}))
const options = { title: 'Conduit', version: '1' }
const viewer = async (opts: OpenApiOptions) => (await Effect.runPromise(openApiViewer(opts))).text()

const Article = Schema.Struct({ slug: Schema.String, title: Schema.String }).annotate({ identifier: 'Article' })

const controllers: ReadonlyArray<ControllerEntry> = [
  {
    route: '/api/articles/[slug]',
    pattern: '/api/articles/:slug',
    options: [],
    methods: {
      GET: {
        declaredErrors: [
          { identity: 'private.ts#A', tag: 'Missing' },
          { identity: 'private.ts#B', tag: 'Gone' },
          { identity: 'private.ts#C', tag: 'Ignored' },
        ],
        summary: 'Read <b>"slug"</b> & more',
        run: () => Effect.void,
        params: Schema.Struct({ slug: Schema.String }),
        query: Schema.Struct({ lang: Schema.optionalKey(Schema.String) }),
        success: Schema.Struct({ article: Article }),
      },
      PUT: {
        run: () => Effect.void,
        params: Schema.Struct({ slug: Schema.String }),
        body: Schema.Struct({ article: Schema.Struct({ title: Schema.String }) }),
      },
    },
  },
  { route: '/healthz', pattern: '/healthz', options: [], methods: { GET: { run: () => Effect.void } } },
]

let discovered = controllers

describe('openApiOf', () => {
  it('requires the security scheme of each operation that documents a 401, and shows it in the reader', async () => {
    const secured = {
      ...options,
      errorResponse: () => (failure: { tag: string }) =>
        failure.tag === 'Missing' ? { status: 401, description: 'Sign in', schema: Schema.String } : undefined,
      security: { name: 'Token', scheme: { type: 'apiKey', in: 'header', name: 'Authorization' } },
    } satisfies OpenApiOptions
    const doc = openApiOf(controllers, secured)
    expect(doc.components.securitySchemes).toEqual({ Token: { type: 'apiKey', in: 'header', name: 'Authorization' } })
    const operations = doc.paths['/api/articles/{slug}'] as Record<string, { security?: unknown }>
    expect(operations['get']!.security).toEqual([{ Token: [] }])
    expect(operations['put']!.security).toBeUndefined()
    discovered = controllers
    const html = await viewer(secured)
    expect(html).toContain('<h2>Authentication</h2>')
    expect(html.split('<code>GET /api/articles/{slug}</code>')[1]!.split('</section>')[0]).toContain('Needs Token.')
    expect(html.split('<code>PUT /api/articles/{slug}</code>')[1]!.split('</section>')[0]).not.toContain('Needs')
  })

  it('reserves names for later success schemas before mapping earlier failures', () => {
    const earlier = {
      ...controllers[1]!,
      methods: { GET: { run: () => Effect.void, declaredErrors: [{ identity: 'A', tag: 'A' }] } },
    }
    const input = [earlier, controllers[0]!]
    const doc = openApiOf(input, {
      ...options,
      errorResponse: ({ route }) =>
        route === '/healthz'
          ? () => ({
              status: 400,
              description: 'Invalid',
              schema: Schema.String.annotate({ identifier: 'Article' }),
            })
          : undefined,
    })
    expect(doc.paths['/api/articles/{slug}']).toEqual(openApiOf(input, options).paths['/api/articles/{slug}'])
  })

  it('rewrites conflicting nested components and removes stale alternatives without a default', async () => {
    const response = (extra: boolean) =>
      Schema.Struct({
        detail: (extra
          ? Schema.Struct({ message: Schema.String, hint: Schema.optionalKey(Schema.String) })
          : Schema.Struct({ message: Schema.String })
        ).annotate({ identifier: 'Detail' }),
      }).annotate({ identifier: 'Article' })
    const selected: OpenApiOptions = {
      ...options,
      errorResponse: ({ method, route }) =>
        method === 'GET' && route === '/api/articles/[slug]'
          ? ({ tag }) => ({
              status: 409,
              description: tag === 'B' ? 'With hint.' : 'Conflict.',
              schema: response(tag === 'B'),
            })
          : undefined,
    }
    const original = controllers[0]!
    const render = async (tags: string[]) => {
      const GET = { ...original.methods.GET!, declaredErrors: tags.map((tag) => ({ tag, identity: tag })) }
      discovered = [{ ...original, methods: { ...original.methods, GET } }]
      const doc = openApiOf(discovered, selected)
      const html = await viewer(selected)
      const schemas = doc.components.schemas as Record<string, any>
      expect(html).toContain(JSON.stringify(schemas, null, 2).replaceAll('"', '&quot;'))
      expect(schemas.Article.properties.slug).toEqual({ type: 'string' })
      const resolve = (ref: any) => schemas[ref.$ref.split('/').pop()]
      const responses = (doc.paths['/api/articles/{slug}']!.get as any).responses
      const body = responses[409]?.content['application/json'].schema
      return { responses, html, body, detail: (ref: any) => resolve(resolve(ref).properties.detail).properties }
    }
    try {
      const both = await render(['A', 'B', 'Duplicate'])
      expect(both.responses[409].description).toBe('Conflict. With hint.')
      expect(both.body.anyOf).toHaveLength(2)
      expect(both.detail(both.body.anyOf[0])).not.toHaveProperty('hint')
      expect(both.detail(both.body.anyOf[1])).toHaveProperty('hint')
      const one = await render(['A'])
      expect(one.detail(one.body)).not.toHaveProperty('hint')
      expect(one.html).not.toContain('hint')
      const none = await render([])
      expect(Object.keys(none.responses)).toEqual(['200'])
      expect(none.html).not.toMatch(/409|Detail/)
    } finally {
      discovered = controllers
    }
  })

  it('groups mapped failures only, without exposing identities or changing legacy neighbors', async () => {
    const selected: OpenApiOptions = {
      ...options,
      errorResponse: ({ method, route }) =>
        method === 'GET' && route === '/api/articles/[slug]'
          ? ({ tag }) =>
              tag === 'Ignored'
                ? undefined
                : {
                    status: 404,
                    description: 'Stop <here>',
                    schema: tag === 'Missing' ? Schema.String : Schema.Boolean,
                  }
          : undefined,
    }
    const doc = openApiOf(controllers, selected)
    const path = '/api/articles/{slug}'
    const responses = (doc.paths[path]!.get as any).responses
    expect(Object.keys(responses)).toEqual(['200', '404'])
    expect(responses[404]).toEqual({
      description: 'Stop <here>',
      content: { 'application/json': { schema: { anyOf: [{ type: 'string' }, { type: 'boolean' }] } } },
    })
    expect(doc.paths[path]!.put).toEqual(openApiOf(controllers, options).paths[path]!.put)
    const html = await viewer(selected)
    expect(html).toContain('Stop &lt;here&gt;')
    expect(html).toContain('&quot;anyOf&quot;')
    expect(html.split('<h3>404</h3>')).toHaveLength(2)
    expect(html.split('<section id="put-')[1]).toEqual((await viewer(options)).split('<section id="put-')[1])
    expect(JSON.stringify(doc) + html).not.toMatch(/private.ts|Missing|Ignored|Gone/)
    const unmapped = openApiOf(controllers, { ...options, errorResponse: () => () => undefined })
    expect(Object.keys((unmapped.paths[path]!.get as any).responses)).toEqual(['200'])
  })

  it('escapes summaries in HTML and omits absent descriptions', async () => {
    expect(await viewer(options)).toContain('Read &lt;b&gt;&quot;slug&quot;&lt;/b&gt; &amp; more')
    expect(openApiOf(controllers, options).paths['/healthz']!.get).not.toHaveProperty('summary')
  })

  it('keeps the generic default in JSON and only the answer schema in legacy HTML', async () => {
    const doc = openApiOf(controllers, options)
    expect(doc.paths['/healthz']!.get).toMatchObject({
      responses: {
        '200': { description: 'Success' },
        default: { description: 'An error, as the Controller maps it' },
      },
    })
    const html = await viewer(options)
    expect(html).toContain('<h3>Answer</h3><pre>')
    expect(html).toContain('<code>GET /healthz</code></h2>\n<form method="post"><h3>Send</h3>')
    expect(html.split('<code>GET /healthz</code>')[1]!.split('</section>')[0]).not.toContain('<h3>Answer')
    expect(html).not.toMatch(/<script|An error, as the Controller maps it/)
  })

  it('selects by folder route and verb even without declarations', () => {
    const doc = openApiOf(controllers, {
      ...options,
      errorResponse: ({ route, method }) =>
        route === '/api/articles/[slug]' && method === 'PUT' ? () => undefined : undefined,
    })
    expect(doc.paths['/api/articles/{slug}']!.put).toHaveProperty('responses', { '200': { description: 'Success' } })
  })
  it('documents each Controller Method under the prefix from its Schemas', () => {
    const doc = openApiOf(controllers, { title: 'Conduit', version: '1', prefix: '/api/' })
    expect(Object.keys(doc.paths)).toEqual(['/api/articles/{slug}'])
    const get = doc.paths['/api/articles/{slug}']!.get as any
    expect(get.parameters).toEqual([
      { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
      { name: 'lang', in: 'query', required: false, schema: { type: 'string' } },
    ])
    expect(get.responses['200'].content['application/json'].schema).toEqual({
      type: 'object',
      required: ['article'],
      properties: { article: { $ref: '#/components/schemas/Article' } },
      additionalProperties: false,
    })
    expect(doc.components.schemas).toHaveProperty('Article')
    const put = doc.paths['/api/articles/{slug}']!.put as any
    expect(put.requestBody.content['application/json'].schema.required).toEqual(['article'])
    expect(put.responses['200'].content).toBeUndefined()
  })

  it("sends a reader form's request through the app, with the token in the scheme's header", async () => {
    discovered = controllers
    const secured = {
      ...options,
      security: { name: 'Token', scheme: { type: 'apiKey', in: 'header', name: 'Authorization' } },
    } satisfies OpenApiOptions
    const seen: Array<globalThis.Request> = []
    const form = new URLSearchParams({
      operation: 'PUT /api/articles/{slug}',
      'path.slug': 'a b',
      query: 'lang=de',
      body: '{"article":{"title":"T"}}',
      token: 'Token abc',
    })
    const response = await Effect.runPromise(
      openApiSend(secured).pipe(
        Effect.provideService(
          Request,
          new globalThis.Request('http://x.test/api/docs', { method: 'POST', body: form }),
        ),
        Effect.provideService(Dispatch, async (request) => {
          seen.push(request)
          return new Response('{"article":{"slug":"a-b"}}', { status: 200 })
        }),
      ),
    )
    const [sent] = seen
    expect([sent!.method, sent!.url, sent!.headers.get('authorization'), await sent!.text()]).toEqual([
      'PUT',
      'http://x.test/api/articles/a%20b?lang=de',
      'Token abc',
      '{"article":{"title":"T"}}',
    ])
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const html = await response.text()
    expect(html.split('<code>PUT /api/articles/{slug}</code>')[1]!.split('</section>')[0]).toContain(
      '<h3>Answered 200</h3><pre>{&quot;article&quot;:{&quot;slug&quot;:&quot;a-b&quot;}}</pre>',
    )
    expect(html).toContain('<label>Authorization header <input name="token" autocomplete="off"></label>')
  })
})
