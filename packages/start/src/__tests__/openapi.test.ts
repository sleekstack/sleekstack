import { Effect, Schema } from 'effect'
import { describe, expect, it } from 'vitest'
import type { ControllerEntry } from '../app'
import { openApiOf } from '../openapi'

const Article = Schema.Struct({ slug: Schema.String, title: Schema.String }).annotate({ identifier: 'Article' })

const controllers: ReadonlyArray<ControllerEntry> = [
  {
    route: '/api/articles/[slug]',
    pattern: '/api/articles/:slug',
    options: [],
    methods: {
      GET: {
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

describe('openApiOf', () => {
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
})
