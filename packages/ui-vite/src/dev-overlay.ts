import { execFile } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { ViteDevServer } from 'vite'

/** What Vite's error overlay shows: the message, the stack, and the file and line it links to. */
export interface OverlayError {
  readonly message: string
  readonly stack: string
  readonly id?: string
  readonly loc?: { readonly file: string; readonly line: number; readonly column: number }
  readonly plugin?: string
}

/** Where `start` looks for the dev error page maker (`DEV_ERROR_PAGE` of `@sleekstack/start`). */
const DEV_ERROR_PAGE = Symbol.for('@sleekstack/start/devErrorPage')

/** The first stack frame in an app file under `root` (not `node_modules`): what the overlay links to. */
export const locationOf = (stack: string, root: string): OverlayError['loc'] => {
  for (const m of stack.matchAll(/(\/[^\s():]+):(\d+):(\d+)/g)) {
    const file = m[1]!
    if (file.startsWith(`${root}/`) && !file.includes('/node_modules/'))
      return { file, line: Number(m[2]), column: Number(m[3]) }
  }
  return undefined
}

/** A server error as the overlay shows it, its stack mapped back to the source files. */
export const overlayOf = (server: Pick<ViteDevServer, 'ssrFixStacktrace'>, error: unknown, root: string) => {
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error))
  server.ssrFixStacktrace(e)
  const stack = e.stack ?? ''
  const loc = locationOf(stack, root)
  return { message: e.message || e.name, stack, ...(loc && { id: loc.file, loc }) } satisfies OverlayError
}

/** A body that opens Vite's overlay on `error` once the page's dev client loads. */
const overlayPage = (error: OverlayError) =>
  `<script type="module">import { ErrorOverlay } from '/@vite/client'\ndocument.body.appendChild(new ErrorOverlay(${JSON.stringify(
    error,
  ).replace(/</g, '\\u003c')}))</script>`

/** The browser half: an error the page reports (`reportError`, an uncaught one, a rejection) opens the overlay. */
export const BROWSER_ERRORS = `import { ErrorOverlay } from '/@vite/client'
const show = (error) => {
  if (document.querySelector('vite-error-overlay')) return
  const e = error instanceof Error ? error : new Error(String(error))
  document.body.appendChild(new ErrorOverlay({ message: e.message || e.name, stack: e.stack ?? '' }))
}
addEventListener('error', (event) => show(event.error ?? event.message))
addEventListener('unhandledrejection', (event) => show(event.reason))`

interface Diagnostic {
  readonly file: string
  readonly line: number
  readonly code: string
  readonly message: string
  readonly fix: ReadonlyArray<string>
  readonly docs: string
}

/** The errors of a `sleekstack check --json` report, every pass. */
export const diagnosticsOf = (report: Record<string, unknown>): Diagnostic[] =>
  Object.entries(report).flatMap(([key, value]) =>
    key === 'components'
      ? (((value as { errors?: Diagnostic[] }).errors ?? []) as Diagnostic[])
      : Array.isArray(value)
        ? (value as Diagnostic[])
        : [],
  )

/**
 * The dev server's error display: a failed server render shows Vite's overlay with its file and line, through `start`;
 * and, when the app has the `sleekstack` CLI, `sleekstack check` runs in a child process at start and after each edit,
 * its first error opening the overlay (a page loaded later gets it too). Returns the cleanup.
 */
export const devOverlay = (server: ViteDevServer, root: string): (() => void) => {
  ;(globalThis as Record<symbol, unknown>)[DEV_ERROR_PAGE] = (error: unknown) =>
    overlayPage(overlayOf(server, error, root))
  const bin = path.join(root, 'node_modules', '.bin', 'sleekstack')
  let shown: OverlayError | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false
  let again = false
  const check = () => {
    if (running) return void (again = true)
    running = true
    execFile(bin, ['check', '--json'], { cwd: root, maxBuffer: 64 * 1024 * 1024 }, (_, stdout) => {
      running = false
      let first: Diagnostic | undefined
      try {
        first = diagnosticsOf(JSON.parse(stdout))[0]
      } catch {
        first = undefined
      }
      shown = first && {
        message: `${first.code}: ${first.message}`,
        stack: [...first.fix.map((f) => `fix: ${f}`), `docs: ${first.docs}`].join('\n'),
        id: path.resolve(root, first.file),
        loc: { file: path.resolve(root, first.file), line: first.line, column: 1 },
        plugin: 'sleekstack check',
      }
      if (shown) server.ws.send({ type: 'error', err: shown })
      if (again) ((again = false), check())
    })
  }
  const later = (file: string) => {
    if (!/\.[cm]?[jt]sx?$/.test(file) || file.includes('/node_modules/')) return
    clearTimeout(timer)
    timer = setTimeout(check, 300)
  }
  const greet = () => shown && server.ws.send({ type: 'error', err: shown })
  if (fs.existsSync(bin)) {
    check()
    server.watcher.on('change', later)
    server.watcher.on('add', later)
    server.ws.on('connection', greet)
  }
  return () => {
    clearTimeout(timer)
    delete (globalThis as Record<symbol, unknown>)[DEV_ERROR_PAGE]
  }
}
