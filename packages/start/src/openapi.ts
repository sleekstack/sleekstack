import { Effect, Schema } from 'effect'
import type { ControllerEntry, ControllerMethodEntry } from './app.js'
import type { Method } from './controller.js'
import { Dispatch, Request } from './services.js'
import { discover } from './start.js'

/** The options of `openApi`. */
export interface OpenApiOptions {
  readonly title: string
  readonly version: string
  readonly description?: string
  /** Only the Controllers whose URL pattern starts with it, such as `/api/`. Default every Controller. */
  readonly prefix?: string
  /** Select by App Directory route and uppercase verb. Return undefined to keep the generic default. */
  readonly errorResponse?: (operation: {
    readonly route: string
    readonly method: Method
  }) =>
    | ((
        failure: NonNullable<ControllerMethodEntry['declaredErrors']>[number],
      ) => { readonly status: number; readonly description: string; readonly schema: AnySchema } | undefined)
    | undefined
  /**
   * How a client authenticates: an OpenAPI security scheme under `name`, required by each operation that documents
   * `status` (default 401) among its error responses.
   */
  readonly security?: {
    readonly name: string
    readonly scheme: Readonly<Record<string, unknown>>
    readonly status?: number
  }
}

/** An OpenAPI 3.1 document, as JSON. */
export type OpenApiDocument = {
  readonly openapi: '3.1.0'
  readonly info: { readonly title: string; readonly version: string; readonly description?: string }
  readonly paths: Record<string, Record<string, unknown>>
  readonly components: {
    readonly schemas: Record<string, unknown>
    readonly securitySchemes?: Record<string, unknown>
  }
}

// Compare the referenced shapes, not just their local names. Number repeated references to terminate cycles.
const schemaKey = (value: unknown, definitions: Record<string, unknown>, prefix: string) => {
  const seen = new Map<string, number>()
  return JSON.stringify(value, (key, part) => {
    if (key === '$ref' && typeof part === 'string' && part.startsWith(prefix)) {
      const name = part.slice(prefix.length)
      if (seen.has(name)) return seen.get(name)
      seen.set(name, seen.size)
      return definitions[name]
    }
    if (Array.isArray(part)) return key === 'required' ? [...part].sort() : part
    if (part && typeof part === 'object')
      return Object.fromEntries(
        Object.keys(part)
          .sort()
          .map((k) => [k, part[k]]),
      )
    return part
  })
}
const local = '#/$defs/'
const component = '#/components/schemas/'

type ResponseInfo = { description: string; content?: { 'application/json': { schema: unknown } } }
type AnySchema = Schema.Codec<any, any, any>

/** `/articles/:slug` and `/files/*path` as OpenAPI paths: `/articles/{slug}`, `/files/{path}`. */
const pathOf = (pattern: string) => pattern.replace(/[:*](\w+)/g, '{$1}')

/**
 * The OpenAPI 3.1 document of `controllers`: one operation per Controller Method, its path parameters, query and JSON
 * body from the Method's input Schemas, and its 200 answer from its success Schema. Named Schemas (an `identifier`
 * annotation) become `components/schemas`. A Schema JSON Schema cannot express is left open (`{}`).
 */
export const openApiOf = (controllers: ReadonlyArray<ControllerEntry>, options: OpenApiOptions): OpenApiDocument => {
  const schemas: Record<string, unknown> = Object.create(null)
  const names = new Map<string, string>()
  const json = (schema: AnySchema): unknown => {
    try {
      const document = Schema.toJsonSchemaDocument(schema, { onExcessProperty: 'error' })
      // Reserve all names before rewriting, including forward and recursive references.
      const aliases = new Map<string, string>()
      for (const [name, definition] of Object.entries(document.definitions)) {
        const key = schemaKey(definition, document.definitions, local)
        let target = names.get(key)
        if (!target) {
          const base = name.replace(/[^\w.-]/g, '_') || 'Schema'
          target = base
          for (let n = 2; Object.hasOwn(schemas, target); n++) target = `${base}_${n}`
          names.set(key, target)
          schemas[target] = undefined
        }
        aliases.set(name, target)
      }
      const refs = (value: unknown): unknown =>
        JSON.parse(JSON.stringify(value), (key, v) =>
          key === '$ref' && typeof v === 'string' && v.startsWith(local)
            ? component + aliases.get(v.slice(local.length))
            : v,
        )
      for (const [name, target] of aliases) schemas[target] ??= refs(document.definitions[name])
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
  const content = (schema: unknown) => ({ 'application/json': { schema } })
  const selected: Array<() => void> = []
  const operation = (method: Method, { route, pattern }: ControllerEntry, m: ControllerMethodEntry) => {
    const parameters = [...fieldsOf(m.params, 'path'), ...fieldsOf(m.query, 'query')]
    const requestBody = m.body && { required: true, content: content(json(m.body)) }
    const responses: Record<string, ResponseInfo> = {
      '200': { description: 'Success', ...(m.success && { content: content(json(m.success)) }) },
    }
    const resolve = options.errorResponse?.({ route, method })
    if (!resolve) responses.default = { description: 'An error, as the Controller maps it' }
    else
      selected.push(() => {
        const groups = new Map<number, { descriptions: Set<string>; bodies: Map<string, unknown> }>()
        for (const failure of m.declaredErrors ?? []) {
          const mapped = resolve(failure)
          if (
            !mapped ||
            !Number.isInteger(mapped.status) ||
            mapped.status < 400 ||
            mapped.status > 599 ||
            !mapped.description.trim()
          )
            continue
          const group = groups.get(mapped.status) ?? {
            descriptions: new Set<string>(),
            bodies: new Map<string, unknown>(),
          }
          group.descriptions.add(mapped.description.trim())
          const body = json(mapped.schema)
          const key = schemaKey(body, schemas, component)
          if (!group.bodies.has(key)) group.bodies.set(key, body)
          groups.set(mapped.status, group)
        }
        for (const [status, { descriptions, bodies }] of groups) {
          const alternatives = [...bodies.values()]
          responses[status] = {
            description: [...descriptions].join(' '),
            content: content(alternatives.length === 1 ? alternatives[0] : { anyOf: alternatives }),
          }
        }
      })
    return {
      operationId: `${method} ${pattern}`,
      ...(m.summary && { summary: m.summary }),
      parameters,
      ...(requestBody && { requestBody }),
      responses,
    }
  }
  const paths: Record<string, Record<string, unknown>> = {}
  for (const c of controllers) {
    if (options.prefix && !c.pattern.startsWith(options.prefix)) continue
    for (const [method, m] of Object.entries(c.methods)) {
      if (m) (paths[pathOf(c.pattern)] ??= {})[method.toLowerCase()] = operation(method as Method, c, m)
    }
  }
  // Adding a public failure must not rename another operation’s input or success component.
  for (const addResponses of selected) addResponses()
  const security = options.security
  if (security)
    for (const methods of Object.values(paths))
      for (const op of Object.values(methods) as Array<{ responses: Record<string, unknown>; security?: unknown }>)
        if (String(security.status ?? 401) in op.responses) op.security = [{ [security.name]: [] }]
  return {
    openapi: '3.1.0',
    info: {
      title: options.title,
      version: options.version,
      ...(options.description && { description: options.description }),
    },
    paths,
    components: {
      schemas,
      ...(options.security && { securitySchemes: { [options.security.name]: options.security.scheme } }),
    },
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

/** An answer the reader sent for one operation, shown beside it. */
interface Sent {
  readonly operation: string
  readonly status: number
  readonly body: string
}

const SENDABLE = new Set(['get', 'post', 'put', 'patch', 'delete'])

const render = (doc: OpenApiDocument, sent?: Sent) => {
  const scheme = Object.values(doc.components.securitySchemes ?? {})[0] as
    { readonly type?: string; readonly in?: string; readonly name?: string } | undefined
  const tokenHeader = scheme?.type === 'apiKey' && scheme.in === 'header' ? scheme.name : undefined
  const pre = (value: unknown) => `<pre>${escape(JSON.stringify(value, null, 2))}</pre>`
  const operations = Object.entries(doc.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, op]) => {
      const o = op as {
        summary?: string
        parameters: unknown[]
        requestBody?: { content: Record<string, { schema: unknown }> }
        responses: Record<string, ResponseInfo>
        security?: ReadonlyArray<Record<string, unknown>>
      }
      const answer = o.responses['200']!.content?.['application/json'].schema
      const answers = o.responses.default
        ? answer
          ? `<h3>Answer</h3>${pre(answer)}`
          : ''
        : Object.entries(o.responses)
            .map(
              ([status, response]) =>
                `<h3>${escape(status)}</h3><p>${escape(response.description)}</p>${response.content ? pre(response.content['application/json'].schema) : ''}`,
            )
            .join('')
      const operation = `${method.toUpperCase()} ${path}`
      const pathParams = (o.parameters as ReadonlyArray<{ readonly name: string; readonly in: string }>).filter(
        (p) => p.in === 'path',
      )
      const send = SENDABLE.has(method)
        ? `<form method="post"><h3>Send</h3><input type="hidden" name="operation" value="${escape(operation)}">` +
          pathParams
            .map((p) => `<p><label>${escape(p.name)} <input name="path.${escape(p.name)}" required></label></p>`)
            .join('') +
          `<p><label>Query <input name="query" placeholder="limit=10&amp;offset=0"></label></p>` +
          (o.requestBody ? `<p><label>Body <textarea name="body" rows="6"></textarea></label></p>` : '') +
          (tokenHeader
            ? `<p><label>${escape(tokenHeader)} header <input name="token" autocomplete="off"></label></p>`
            : '') +
          `<button>Send</button></form>`
        : ''
      const shown =
        sent?.operation === operation ? `<h3>Answered ${sent.status}</h3><pre>${escape(sent.body)}</pre>` : ''
      return `<section id="${escape(`${method}-${path}`)}"><h2><code>${escape(operation)}</code></h2>
${o.summary ? `<p>${escape(o.summary)}</p>` : ''}${o.security ? `<p><strong>Needs ${escape(Object.keys(o.security[0]!).join(', '))}.</strong></p>` : ''}${o.parameters.length ? `<h3>Parameters</h3>${pre(o.parameters)}` : ''}${o.requestBody ? `<h3>Body</h3>${pre(o.requestBody.content['application/json']!.schema)}` : ''}${answers}${send}${shown}</section>`
    }),
  )
  const schemes = doc.components.securitySchemes
    ? `<section id="security"><h2>Authentication</h2>${pre(doc.components.securitySchemes)}</section>`
    : ''
  const components = Object.keys(doc.components.schemas).length
    ? `<section id="schemas"><h2>Schemas</h2>${pre(doc.components.schemas)}</section>`
    : ''
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(doc.info.title)}</title></head>
<body><main><h1>${escape(doc.info.title)} <small>${escape(doc.info.version)}</small></h1>${doc.info.description ? `<p>${escape(doc.info.description)}</p>` : ''}
${schemes}${operations.join('\n')}${components}</main></body></html>`
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

/**
 * `openApi` as a page people read: each operation with its parameters, body and answer Schemas, and a form that sends a
 * request to it through the app (`openApiSend` answers the form). Rendered on the server with no script or inline style,
 * so it works under the app's Content Security Policy.
 */
export const openApiViewer = (options: OpenApiOptions): Effect.Effect<Response> =>
  Effect.map(openApi(options), (doc) => render(doc))

/**
 * Answers a reader form: sends its request through the app with `Dispatch`, the token in the security scheme's header,
 * and shows the reader again with the status and body beside the operation. Serve it as the reader's `POST`.
 */
export const openApiSend = (options: OpenApiOptions): Effect.Effect<Response, never, Request | Dispatch> =>
  Effect.gen(function* () {
    const doc = yield* openApi(options)
    const request = yield* Request
    const dispatch = yield* Dispatch
    const form = yield* Effect.promise(() => request.formData().catch(() => new FormData()))
    const field = (name: string) => {
      const value = form.get(name)
      return typeof value === 'string' ? value : ''
    }
    const operation = field('operation')
    const [method = '', path = ''] = operation.split(' ')
    const op = (doc.paths[path] as Record<string, unknown> | undefined)?.[method.toLowerCase()]
    if (!op || !SENDABLE.has(method.toLowerCase())) return render(doc)
    const filled = path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(field(`path.${name}`)))
    const query = field('query').replace(/^\?/, '')
    const target = new URL(`${filled}${query ? `?${query}` : ''}`, request.url)
    const headers = new Headers({ origin: target.origin, accept: 'application/json' })
    const scheme = options.security?.scheme as { type?: string; in?: string; name?: string } | undefined
    const token = field('token').trim()
    if (token && scheme?.type === 'apiKey' && scheme.in === 'header' && scheme.name) headers.set(scheme.name, token)
    const body = method === 'GET' || method === 'DELETE' ? undefined : field('body').trim() || undefined
    if (body) headers.set('content-type', 'application/json')
    const answer = yield* Effect.promise(() => dispatch(new globalThis.Request(target, { method, headers, body })))
    const text = yield* Effect.promise(() => answer.text())
    const response = render(doc, { operation, status: answer.status, body: text.slice(0, 64 * 1024) })
    response.headers.set('cache-control', 'private, no-store')
    return response
  })
