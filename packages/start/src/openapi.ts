import { Effect, Schema } from 'effect'
import type { ControllerEntry, ControllerMethodEntry } from './app'
import { discover } from './start'

/** The options of `openApi`. */
export interface OpenApiOptions {
  readonly title: string
  readonly version: string
  readonly description?: string
  /** Only the Controllers whose URL pattern starts with it, such as `/api/`. Default every Controller. */
  readonly prefix?: string
}

/** An OpenAPI 3.1 document, as JSON. */
export type OpenApiDocument = {
  readonly openapi: '3.1.0'
  readonly info: { readonly title: string; readonly version: string; readonly description?: string }
  readonly paths: Record<string, Record<string, unknown>>
  readonly components: { readonly schemas: Record<string, unknown> }
}

type AnySchema = Schema.Codec<any, any, any>

/** `/articles/:slug` and `/files/*path` as OpenAPI paths: `/articles/{slug}`, `/files/{path}`. */
const pathOf = (pattern: string) => pattern.replace(/[:*](\w+)/g, '{$1}')

/**
 * The OpenAPI 3.1 document of `controllers`: one operation per Controller Method, its path parameters, query and JSON
 * body from the Method's input Schemas, and its 200 answer from its success Schema. Named Schemas (an `identifier`
 * annotation) become `components/schemas`. A Schema JSON Schema cannot express is left open (`{}`).
 */
export const openApiOf = (controllers: ReadonlyArray<ControllerEntry>, options: OpenApiOptions): OpenApiDocument => {
  const schemas: Record<string, unknown> = {}
  // JSON Schema's local `$defs` refs as OpenAPI component refs.
  const refs = (value: unknown): unknown =>
    JSON.parse(JSON.stringify(value), (key, v) =>
      key === '$ref' && typeof v === 'string' ? v.replace('#/$defs/', '#/components/schemas/') : v,
    )
  const json = (schema: AnySchema): unknown => {
    try {
      const document = Schema.toJsonSchemaDocument(schema, { onExcessProperty: 'error' })
      Object.assign(schemas, refs(document.definitions))
      return refs(document.schema)
    } catch {
      return {}
    }
  }
  const fieldsOf = (schema: AnySchema | undefined, where: 'path' | 'query') => {
    if (!schema) return []
    const object = json(schema) as { properties?: Record<string, unknown>; required?: ReadonlyArray<string> }
    return Object.entries(object.properties ?? {}).map(([name, field]) => ({
      name,
      in: where,
      required: where === 'path' || (object.required ?? []).includes(name),
      schema: field,
    }))
  }
  const operation = (method: string, pattern: string, m: ControllerMethodEntry) => ({
    operationId: `${method} ${pattern}`,
    parameters: [...fieldsOf(m.params, 'path'), ...fieldsOf(m.query, 'query')],
    ...(m.body && { requestBody: { required: true, content: { 'application/json': { schema: json(m.body) } } } }),
    responses: {
      '200': {
        description: 'Success',
        ...(m.success && { content: { 'application/json': { schema: json(m.success) } } }),
      },
      default: { description: 'An error, as the Controller maps it' },
    },
  })
  const paths: Record<string, Record<string, unknown>> = {}
  for (const c of controllers) {
    if (options.prefix && !c.pattern.startsWith(options.prefix)) continue
    for (const [method, m] of Object.entries(c.methods)) {
      if (m) (paths[pathOf(c.pattern)] ??= {})[method.toLowerCase()] = operation(method, c.pattern, m)
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: options.title,
      version: options.version,
      ...(options.description && { description: options.description }),
    },
    paths,
    components: { schemas },
  }
}

/** The app's Controllers, from the discovered app (through `start`'s import, the one the Vite plugin redirects). */
const discovered = Effect.promise(() => discover().then((app) => app.controllers))

/** The OpenAPI 3.1 document of the app's Controllers (see `openApiOf`). */
export const openApi = (options: OpenApiOptions): Effect.Effect<OpenApiDocument> =>
  Effect.map(discovered, (controllers) => openApiOf(controllers, options))

/** `openApi` as a Controller's JSON answer: serve it at `/api/openapi.json`. */
export const openApiJson = (options: OpenApiOptions): Effect.Effect<Response> =>
  Effect.map(openApi(options), (document) => Response.json(document))

const escape = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/**
 * `openApi` as a page people read: each operation with its parameters, body and answer Schemas. Rendered on the server
 * with no script or inline style, so it works under the app's Content Security Policy.
 */
export const openApiViewer = (options: OpenApiOptions): Effect.Effect<Response> =>
  Effect.map(openApi(options), (doc) => {
    const pre = (value: unknown) => `<pre>${escape(JSON.stringify(value, null, 2))}</pre>`
    const operations = Object.entries(doc.paths).flatMap(([path, methods]) =>
      Object.entries(methods).map(([method, op]) => {
        const o = op as { parameters: unknown[]; requestBody?: { content: Record<string, { schema: unknown }> } }
        const answer = (op as { responses: { '200': { content?: Record<string, { schema: unknown }> } } }).responses[
          '200'
        ].content?.['application/json']?.schema
        return `<section id="${escape(`${method}-${path}`)}"><h2><code>${method.toUpperCase()} ${escape(path)}</code></h2>
${o.parameters.length ? `<h3>Parameters</h3>${pre(o.parameters)}` : ''}${o.requestBody ? `<h3>Body</h3>${pre(o.requestBody.content['application/json']!.schema)}` : ''}${answer ? `<h3>Answer</h3>${pre(answer)}` : ''}</section>`
      }),
    )
    const components = Object.keys(doc.components.schemas).length
      ? `<section id="schemas"><h2>Schemas</h2>${pre(doc.components.schemas)}</section>`
      : ''
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(doc.info.title)}</title></head>
<body><main><h1>${escape(doc.info.title)} <small>${escape(doc.info.version)}</small></h1>${doc.info.description ? `<p>${escape(doc.info.description)}</p>` : ''}
${operations.join('\n')}${components}</main></body></html>`
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  })
