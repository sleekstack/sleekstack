/**
 * packages/testing/src/browser.ts
 *
 * `@sleekstack/testing/browser`: a browser over a real app in a Node test. A jsdom window, a `fetch` that sends the
 * browser's calls to the app with this origin and the cookie jar, and `open`, which loads a page from the app and
 * hydrates it. Pages, cookies and the hydrated router are reset after each test; the window goes after the file.
 */
import { afterAll, afterEach } from 'vitest'
import { builtinEnvironments } from 'vitest/runtime'

/** A running client router, as `startRouter` returns it. */
export interface Hydrated {
  dispose(): Promise<void>
}

export interface BrowserOptions<N extends Hydrated> {
  /** The window's address, whose origin the app sees. */
  readonly url: string
  /** The app the browser's calls and page loads reach. */
  readonly app: { readonly fetch: (request: Request) => Promise<Response> }
  /** Hydrates the server's page in `container`, as the app's client entry does. */
  readonly hydrate: (container: HTMLElement, path: string, store: unknown) => Promise<N>
  /**
   * Runs on each browser call before it reaches the app, with the call's path (`/_sleek/fn/` dropped from a Server
   * Service call). A `Response` answers instead of the app.
   */
  readonly intercept?: (call: string, init: RequestInit) => Promise<Response | void> | Response | void
  /** Runs on each browser call after the app answered, before the browser sees it. */
  readonly answered?: (call: string) => Promise<void> | void
}

export interface Browser<N extends Hydrated> {
  /** The session cookie pair this browser sends (`name=value`), `''` for none. The app's `Set-Cookie` updates it. */
  cookie: string
  /** The page `open` loaded, attached to `document.body`. */
  readonly container: HTMLElement
  /** The router `open` started. */
  readonly nav: N | undefined
  /** The answer to a document request for `path`, with this browser's cookie. */
  serve(path: string): Promise<Response>
  /** Loads `path` as a browser does: the app's page, hydrated. Fails unless the app answers 200. */
  open(path: string, options?: { store?: unknown; response?: Promise<Response> }): Promise<{ html: string }>
  /**
   * Calls Server Service method `id` straight on the app, as the holder of `session` (another browser); returns the
   * answer, its decoded body and the session cookie it set (else `session`).
   */
  call(id: string, input: unknown, session?: string): Promise<{ response: Response; result: any; session: string }>
  /** Disposes the router `open` started and removes its page, as leaving the page does. */
  close(): Promise<void>
  /** The file a form's file field sends, for a jsdom input that cannot hold one. */
  select(file: File | undefined): void
}

const NodeFormData = globalThis.FormData
const NodeFile = globalThis.File
const nodeFetch = globalThis.fetch

const bytesOf = (blob: Blob) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new window.FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })

/** Installs a jsdom window at `options.url` and a browser over `options.app`. Call once per test file. */
export const browser = async <N extends Hydrated>(options: BrowserOptions<N>): Promise<Browser<N>> => {
  const env = await builtinEnvironments.jsdom.setup(globalThis, { jsdom: { url: options.url } })
  const { app } = options
  let selection: File | undefined
  let nav: N | undefined
  let container: HTMLElement | undefined
  const self: Browser<N> = {
    cookie: '',
    get container() {
      return container!
    },
    get nav() {
      return nav
    },
    serve: (path) =>
      app.fetch(new Request(new URL(path, location.origin), { headers: self.cookie ? { cookie: self.cookie } : {} })),
    async open(path, { store, response = self.serve(path) } = {}) {
      const page = await response
      if (page.status !== 200) throw new Error(`${path} answered ${page.status}`)
      history.replaceState(null, '', path)
      container = document.body.appendChild(document.createElement('div'))
      const html = await page.text()
      container.innerHTML = html
      nav = await options.hydrate(container, path, store)
      return { html }
    },
    async call(id, input, session = '') {
      const response = await app.fetch(
        new Request(new URL(`/_sleek/fn/${id}`, location.origin), {
          method: 'POST',
          headers: { origin: location.origin, 'content-type': 'application/json', ...(session && { cookie: session }) },
          body: JSON.stringify(input),
        }),
      )
      const result = await response.json()
      return { response, result, session: response.headers.getSetCookie()[0]?.split(';')[0] ?? session }
    },
    async close() {
      const running = nav
      nav = undefined
      container?.remove()
      container = undefined
      await running?.dispose()
    },
    select: (file) => void (selection = file),
  }

  window.scrollTo = (() => {}) as never // a navigation scrolls; jsdom has no layout
  globalThis.fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input), location.href)
    const headers = new Headers(init.headers)
    headers.set('origin', location.origin)
    if (self.cookie) headers.set('cookie', self.cookie)
    const call = url.pathname.replace('/_sleek/fn/', '')
    const instead = await options.intercept?.(call, init)
    if (instead) return instead
    // Undici cannot send jsdom's FormData or Files: rebuild the body in Node's realm.
    if (init.body instanceof window.FormData) {
      const body = new NodeFormData()
      for (const [key, value] of init.body.entries())
        body.append(
          key,
          typeof value === 'string'
            ? value
            : (selection ?? new NodeFile([await bytesOf(value)], value.name, { type: value.type })),
        )
      init = { ...init, body }
    }
    const response = await app.fetch(new Request(url, { ...init, headers }))
    for (const line of response.headers.getSetCookie())
      self.cookie = line.includes('Max-Age=0') ? '' : line.split(';')[0]!
    await options.answered?.(call)
    return response
  }

  afterEach(async () => {
    await self.close()
    self.cookie = ''
    selection = undefined
  })
  afterAll(() => {
    globalThis.fetch = nodeFetch
    return env.teardown(globalThis)
  })
  return self
}
