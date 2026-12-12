import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import type { Start } from './start'

const APP = '<div id="app"></div>'
// `HEAD_HEADER` of `@sleekstack/router`, not imported: a Vite config loads this module under Node's own resolver,
// which the router's extensionless dist imports do not satisfy.
const HEAD_HEADER = 'x-sleek-head'

const urlOf = (req: IncomingMessage, publicOrigin?: string): URL => {
  const target = req.url ?? '/'
  if (publicOrigin === undefined) return new URL(target, `http://${req.headers.host ?? 'localhost'}`)
  const url = target.startsWith('/') ? new URL(publicOrigin + target) : new URL(target, publicOrigin)
  if (url.origin !== publicOrigin) throw new TypeError('Request target does not match publicOrigin')
  return url
}

const requestAt = (req: IncomingMessage, url: URL): Request => {
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) for (const v of [value ?? []].flat()) headers.append(name, v)
  if (req.socket?.remoteAddress) headers.append('x-forwarded-for', req.socket.remoteAddress)
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : (Readable.toWeb(req) as ReadableStream)
  return new Request(url, { method: req.method, headers, body, duplex: 'half' } as RequestInit)
}

/** The web `Request` for a Node request. The socket's address goes last in `X-Forwarded-For`, as a proxy adds it. */
export const toRequest = (req: IncomingMessage): Request => requestAt(req, urlOf(req))

/** Writes `response` to `res`, its body chunk by chunk as it comes; a client that leaves cancels it. */
export const send = (response: Response, res: ServerResponse): void => {
  res.statusCode = response.status
  response.headers.forEach((value, name) => name !== 'set-cookie' && res.setHeader(name, value))
  const cookies = response.headers.getSetCookie()
  if (cookies.length) res.setHeader('set-cookie', cookies)
  if (!response.body || res.req?.method === 'HEAD') return void res.end()
  const chunks = Readable.fromWeb(response.body as never)
  res.on('close', () => chunks.destroy())
  chunks.pipe(res)
}

/**
 * A page answer (one carrying `HEAD_HEADER`) inside `document`, the app's built `index.html`: the page's head tags
 * before `</head>` (its title replacing the document's own), its `Content-Language` on `<html lang>`, and its body in
 * `<div id="app">`, streamed as it comes. Any other answer as it is.
 */
export const inDocument = (response: Response, document: string): Response => {
  const head = response.headers.get(HEAD_HEADER)
  if (head === null) return response
  const tags = decodeURIComponent(head)
  const language = response.headers.get('content-language')
  let html = tags.includes('<title>') ? document.replace(/<title>[^<]*<\/title>\s*/, '') : document
  if (language) html = html.replace(/<html[^>]*>/, `<html lang="${encodeURIComponent(language)}">`)
  html = html.replace('</head>', () => `${tags}</head>`)
  const at = html.indexOf(APP) + APP.length - '</div>'.length
  const encoder = new TextEncoder()
  const body = response.body
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(html.slice(0, at)))
      if (body) for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) controller.enqueue(chunk)
      controller.enqueue(encoder.encode(html.slice(at)))
      controller.close()
    },
  })
  const headers = new Headers(response.headers)
  headers.delete(HEAD_HEADER)
  headers.delete('content-length')
  return new Response(stream, { status: response.status, headers })
}

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
}

/** Options for `serve`. */
export interface ServeOptions {
  /** The client build's folder: its files are served as they are, and its `index.html` wraps every page. */
  readonly client: string | URL
  /** Default: `PORT`, else 3000. */
  readonly port?: number
  /** Default: `HOST`, else every interface. */
  readonly host?: string
  /** The external HTTP(S) origin for a server behind a reverse proxy. Forwarded origin headers are not trusted. */
  readonly publicOrigin?: string
}

/**
 * Serves `app` on Node: a GET or HEAD for a file of the client build answers with it (`/assets/` files, whose names
 * carry their hash, cached for a year), the template `index.html` excepted; every other request goes to `app.fetch`,
 * its pages inside the template.
 */
export const serve = (app: Start, options: ServeOptions): Server => {
  let publicOrigin: string | undefined
  if (options.publicOrigin !== undefined) {
    const origin = URL.parse(options.publicOrigin)
    if (!origin || !/^https?:\/\/[^\s/@?#\\]+\/?$/i.test(options.publicOrigin))
      throw new TypeError('publicOrigin must be an HTTP(S) origin without credentials, path, query or fragment')
    publicOrigin = origin.origin
  }
  const root = resolve(options.client instanceof URL ? fileURLToPath(options.client) : options.client)
  const document = readFileSync(join(root, 'index.html'), 'utf8')
  const fileOf = (pathname: string) => {
    let file: string
    try {
      file = join(root, decodeURIComponent(pathname))
    } catch {
      return undefined
    }
    if (!file.startsWith(root + sep) || file === join(root, 'index.html')) return undefined
    return statSync(file, { throwIfNoEntry: false })?.isFile() ? file : undefined
  }
  const server = createServer((req, res) => {
    let request: Request
    let pathname: string
    try {
      const url = urlOf(req, publicOrigin)
      pathname = url.pathname
      request = requestAt(req, url)
    } catch {
      res.statusCode = 400
      return void res.end()
    }
    const file = req.method === 'GET' || req.method === 'HEAD' ? fileOf(pathname) : undefined
    if (file) {
      res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream')
      res.setHeader(
        'cache-control',
        pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      )
      if (req.method === 'HEAD') return void res.end()
      return void createReadStream(file).pipe(res)
    }
    app
      .fetch(request)
      .then((response) => send(inDocument(response, document), res))
      .catch((error: unknown) => {
        console.error(error)
        if (!res.headersSent) res.statusCode = 500
        res.end()
      })
  })
  return server.listen(options.port ?? Number(process.env['PORT'] ?? 3000), options.host ?? process.env['HOST'])
}
