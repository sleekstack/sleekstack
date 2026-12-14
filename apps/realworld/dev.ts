import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Start } from '@sleekstack/start'
import { inDocument, send, toRequest } from '@sleekstack/start/node'

/** The `index.html` document for `url`, as Vite serves it; the rendered page goes into its `<div id="app">`. */
export type DocumentOf = (url: string) => Promise<string>

/** Whether a Controller serves `pathname`: `isControllerPath` of `virtual:sleek/server-app`, once it has loaded. */
export type IsControllerPath = (pathname: string) => boolean | Promise<boolean>

/** The header a page answer carries (`HEAD_HEADER` of `@sleekstack/router`). */
const HEAD_HEADER = 'x-sleek-head'

/** Server Service calls, page navigations and Controller paths go to `start`; Vite serves modules and assets. */
const forStart = (req: IncomingMessage, pathname: string, isControllerPath: IsControllerPath) =>
  req.url!.startsWith('/_sleek/') ||
  ((req.method === 'GET' || req.method === 'HEAD') && (req.headers.accept ?? '').includes('text/html')) ||
  isControllerPath(pathname)

/**
 * Connect middleware for the Vite dev server: a Server Service call, a page navigation or a request to a Controller
 * path goes, as a web `Request`, to the `start` entry that `load` returns; every other request goes on to Vite. A page
 * answer goes out inside the document `documentOf` gives, as the production server (`serve` of
 * `@sleekstack/start/node`) sends it inside the built one.
 */
export const devMiddleware =
  (load: () => Promise<Start>, documentOf: DocumentOf, isControllerPath: IsControllerPath) =>
  (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void): void => {
    if (!req.url) return next()
    const url = req.url
    const forward = async () => {
      const app = await load()
      const response = await app.fetch(toRequest(req))
      send(
        response.headers.has(HEAD_HEADER) ? inDocument(response, await documentOf(url), app.publicTransfer) : response,
        res,
      )
    }
    Promise.resolve()
      .then(() => forStart(req, new URL(url, 'http://x').pathname, isControllerPath))
      .then((yes) => (yes ? forward().catch(next) : next()), next)
  }
