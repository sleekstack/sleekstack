import { execFile, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { SourceMap, type SourceMapPayload } from 'node:module'
import { fileURLToPath } from 'node:url'
import type { IncomingMessage } from 'node:http'
import type { ViteDevServer, WebSocketClient } from 'vite'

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
  for (const m of stack.matchAll(/(?:file:\/\/)?(\/[^:\n]+):(\d+):(\d+)/g)) {
    const file = path.normalize(m[1]!)
    if (appFile(file, root) && Number(m[2]) > 0 && Number(m[3]) > 0)
      return { file, line: Number(m[2]), column: Number(m[3]) }
  }
  return undefined
}

/** A server error as the overlay shows it, its stack mapped back to the source files. */
export const overlayOf = (server: Pick<ViteDevServer, 'ssrFixStacktrace'>, error: unknown, root: string) => {
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : String(error))
  try {
    server.ssrFixStacktrace(e)
  } catch {
    // A missing transform must not turn a recovered stream into a failed response.
    return { message: e.message || e.name, stack: e.stack ?? '' }
  }
  const stack = e.stack ?? ''
  const loc = locationOf(stack, root)
  return { message: e.message || e.name, stack, ...(loc && { id: loc.file, loc }) } satisfies OverlayError
}

/** A body that opens Vite's overlay on `error` once the page's dev client loads. */
const overlayPage = (error: OverlayError) =>
  `<script type="module">import { ErrorOverlay } from '/@vite/client'\ndocument.body.appendChild(new ErrorOverlay(${JSON.stringify(
    error,
  ).replace(/</g, '\\u003c')}))</script>`

/** This inline dev module has its own hot context, independent of the app's HMR boundaries. */
export const BROWSER_ERRORS = String.raw`import { ErrorOverlay, createHotContext } from '/@vite/client'
const hot = createHotContext('/@sleekstack/dev-overlay')
const failures = new Map()
let checks = []
let panel, sequence = 0
const detach = () => {
  if (panel) ErrorOverlay.prototype.close.call(panel)
  panel = undefined
}
const render = () => {
  detach()
  const reports = [...failures.values(), ...checks]
  if (!reports.length) return
  panel = new ErrorOverlay({ message: '', stack: '' }, false)
  panel.close = () => {
    failures.clear()
    detach()
  }
  const root = panel.shadowRoot
  const tip = root.querySelector('.tip')
  const box = root.querySelector('.window')
  box.replaceChildren()
  for (const report of reports) {
    const line = (name, text) => {
      const pre = document.createElement('pre')
      pre.className = name
      pre.textContent = text
      box.append(pre)
      return pre
    }
    line('message message-body', report.message).style.overflowWrap = 'anywhere'
    if (report.loc) {
      const { file, line: row, column } = report.loc
      const target = file + ':' + row + ':' + column
      const link = document.createElement('button')
      link.type = 'button'
      link.className = 'file-link'
      link.textContent = target
      link.style.cssText = 'background:none;border:none;color:inherit;font:inherit;text-align:left;overflow-wrap:anywhere;white-space:normal;min-height:44px;max-width:100%'
      link.onclick = () => fetch('/__open-in-editor?file=' + encodeURIComponent(target))
      line('file', '').append(link)
    }
    if (report.stack) line('stack', report.stack)
  }
  box.append(tip)
  document.body.append(panel)
}
const show = (kind, error) => {
  const id = ++sequence
  const message = error?.message || error?.name || String(error)
  const stack = typeof error?.stack === 'string' ? error.stack : ''
  failures.set(id, { id, kind, message, stack })
  render()
  const frames = []
  for (const match of stack.slice(0, 32768).matchAll(/(https?:\/\/[^\s]+?):(\d+):(\d+)\)?(?:\s|$)/g)) {
    if (match[1].length <= 2048 && match[1].startsWith(location.origin + '/'))
      frames.push({ url: match[1], line: Number(match[2]), column: Number(match[3]) })
    if (frames.length === 16) break
  }
  if (frames.length) hot.send('sleek:map', { id, frames })
}
const positive = value => Number.isSafeInteger(value) && value > 0
const validLocation = loc => typeof loc?.file === 'string' && loc.file.length > 0 && positive(loc.line) && positive(loc.column)
const mapped = reply => {
  const report = failures.get(reply?.id)
  if (!report || !validLocation(reply.loc) || report.loc) return
  report.loc = reply.loc
  if (panel?.isConnected) render()
}
hot.on('sleek:mapped', mapped)
let token = 0, session, revision = -1
const ready = () => hot.send('sleek:checks:ready', { token: ++token })
const disconnected = () => { token++; session = undefined }
const replace = snapshot => {
  if (!snapshot || typeof snapshot.session !== 'string' || !Number.isSafeInteger(snapshot.revision) || !Array.isArray(snapshot.findings)) return
  if (snapshot.token !== undefined && snapshot.token !== token) return
  if (!snapshot.findings.every(item => item && validLocation({ ...item, column: item.column ?? 1 }) &&
    typeof item.message === 'string' && typeof item.code === 'string' && typeof item.docs === 'string' &&
    Array.isArray(item.fix) && item.fix.every(fix => typeof fix === 'string'))) return
  if (snapshot.session !== session) {
    if (snapshot.token !== token) return
    session = snapshot.session
    revision = -2
  }
  if (snapshot.revision <= revision) return
  revision = snapshot.revision
  checks = snapshot.findings.map(({ file, line, column = 1, code, message, fix, docs }, index) => ({
    message: (index + 1) + '/' + snapshot.findings.length + ' ' + code + ': ' + message,
    loc: { file, line, column },
    stack: [...fix.map(item => 'fix: ' + item), 'docs: ' + docs].join('\n'),
  }))
  render()
}
hot.on('sleek:checks', replace)
hot.on('vite:ws:connect', ready)
hot.on('vite:ws:disconnect', disconnected)
// Vite otherwise reloads the document on its first update with an overlay open.
hot.on('vite:beforeUpdate', detach)
hot.on('vite:afterUpdate', render)
const consume = () => {
  for (const marker of document.querySelectorAll('template[data-sleek-dev]')) {
    marker.remove()
    try {
      const report = JSON.parse(marker.content.textContent)
      if (typeof report.message !== 'string' || (report.loc && !validLocation(report.loc))) continue
      const id = ++sequence
      failures.set(id, { ...report, id, kind: 'stream' })
      render()
    } catch { /* An incomplete marker must not mask other failures. */ }
  }
}
const observer = new MutationObserver(consume)
observer.observe(document.body, { childList: true, subtree: true })
consume()
const thrown = event => show('error', event.error ?? event.message)
const rejected = event => show('rejection', event.reason)
addEventListener('error', thrown)
addEventListener('unhandledrejection', rejected)
const dispose = () => {
  observer.disconnect()
  removeEventListener('error', thrown)
  removeEventListener('unhandledrejection', rejected)
  removeEventListener('pagehide', dispose)
  hot.off('sleek:mapped', mapped)
  hot.off('sleek:checks', replace)
  hot.off('vite:ws:connect', ready)
  hot.off('vite:ws:disconnect', disconnected)
  hot.off('vite:beforeUpdate', detach)
  hot.off('vite:afterUpdate', render)
  failures.clear()
  detach()
}
addEventListener('pagehide', dispose)
hot.dispose(dispose)
ready()`

const appFile = (file: string, root: string) => {
  const relative = path.relative(root, file)
  return (
    relative &&
    !path.isAbsolute(relative) &&
    !relative.startsWith('..') &&
    !relative.split(path.sep).includes('node_modules')
  )
}

/** A lookup must not trigger module resolution, a transform, or a read from the filesystem. */
const original = (server: ViteDevServer, root: string, origin: string, frame: unknown): OverlayError['loc'] => {
  if (!frame || typeof frame !== 'object') return
  const { url, line, column } = frame as Record<string, unknown>
  if (
    typeof url !== 'string' ||
    url.length > 2048 ||
    typeof line !== 'number' ||
    typeof column !== 'number' ||
    !Number.isSafeInteger(line) ||
    !Number.isSafeInteger(column) ||
    line < 1 ||
    column < 1
  )
    return
  try {
    const parsed = new URL(url)
    if (parsed.origin !== origin || parsed.username || parsed.password || parsed.hash) return
    const base = server.config.base
    if (!parsed.pathname.startsWith(base)) return
    const key = '/' + decodeURI(parsed.pathname.slice(base.length))
    const version = parsed.searchParams.get('t')
    if (parsed.searchParams.getAll('t').length > 1) return
    parsed.searchParams.delete('t')
    parsed.searchParams.delete('import')
    const mod = server.environments.client.moduleGraph.urlToModuleMap.get(key + parsed.search)
    const result = mod?.transformResult
    if (!mod?.file || !appFile(mod.file, root) || !result?.map || typeof result.map === 'string') return
    if (version !== (mod.lastHMRTimestamp ? String(mod.lastHMRTimestamp) : null)) return
    const generated = result.code.split('\n', line)[line - 1]
    if (!generated || column > generated.length) return
    const map = new SourceMap(result.map as SourceMapPayload)
    const entry = map.findEntry(line - 1, column - 1)
    if (
      !('originalSource' in entry) ||
      !entry.originalSource ||
      entry.generatedLine !== line - 1 ||
      entry.generatedColumn >= column
    )
      return
    const source = entry.originalSource
    if (!source.startsWith('file:') && /^[a-z]+:/i.test(source)) return
    const file = source.startsWith('file:') ? fileURLToPath(source) : path.resolve(path.dirname(mod.file), source)
    if (!appFile(file, root) || !/\.[cm]?[jt]sx?$/.test(file) || entry.originalLine < 0 || entry.originalColumn < 0)
      return
    return { file, line: entry.originalLine + 1, column: entry.originalColumn + 1 }
  } catch {
    // Invalid URLs and incomplete source maps leave the immediate message intact.
    return
  }
}

interface Diagnostic {
  readonly file: string
  readonly line: number
  readonly column?: number
  readonly code: string
  readonly message: string
  readonly fix: ReadonlyArray<string>
  readonly docs: string
}

/** The errors of a `sleekstack check --json` report, every pass. */
export const diagnosticsOf = (report: Record<string, unknown>, root?: string): Diagnostic[] => {
  const findings = new Map<string, Diagnostic>()
  for (const [key, value] of Object.entries(report)) {
    if (key === 'ok') continue
    const errors = key === 'components' ? (value as { errors: unknown }).errors : value
    if (!Array.isArray(errors)) throw new Error('Invalid pass: ' + key)
    for (const item of errors as Diagnostic[]) {
      const { line, column, code, message, fix, docs } = item
      if (
        !Number.isSafeInteger(line) ||
        line < 1 ||
        (column !== undefined && (!Number.isSafeInteger(column) || column < 1)) ||
        typeof code !== 'string' ||
        typeof message !== 'string' ||
        typeof docs !== 'string' ||
        !Array.isArray(fix) ||
        !fix.every((f) => typeof f === 'string')
      )
        throw new Error('Invalid finding: ' + key)
      const file = root ? path.resolve(root, item.file) : path.normalize(item.file)
      const id = JSON.stringify([file, line, column, code, message])
      if (!findings.has(id)) findings.set(id, { ...item, file })
    }
  }
  return [...findings.values()]
}

/**
 * The dev server's error display: a failed server render shows Vite's overlay with its file and line, through `start`;
 * and, when the app has the `sleekstack` CLI, `sleekstack check` runs in a child process at start and after each edit,
 * replacing the complete snapshot for open and newly connected pages. Returns the cleanup.
 */
export const devOverlay = (server: ViteDevServer, root: string): (() => void) => {
  const hooks = globalThis as Record<symbol, unknown>
  const page = Object.assign((error: unknown) => overlayPage(overlayOf(server, error, root)), {
    late(error: unknown) {
      const data = JSON.stringify(overlayOf(server, error, root))
        .replace(/</g, '\\u003c')
        .replace(/&/g, '\\u0026')
      return `<template data-sleek-dev>${data}</template>`
    },
  })
  hooks[DEV_ERROR_PAGE] = page
  const origins = new WeakMap<object, string>()
  const connect = (socket: object, request: IncomingMessage) => {
    const origin = request.headers.origin
    if (origin && /^https?:\/\//.test(origin)) origins.set(socket, origin)
  }
  const map = (request: unknown, client: WebSocketClient) => {
    if (!request || typeof request !== 'object') return
    const { id, frames } = request as Record<string, unknown>
    if (!Number.isSafeInteger(id) || !Array.isArray(frames)) return
    const origin = origins.get(client.socket)
    if (origin) {
      for (const frame of frames.slice(0, 16)) {
        const loc = original(server, root, origin, frame)
        if (loc) return client.send('sleek:mapped', { id, loc })
      }
    }
    client.send('sleek:mapped', { id })
  }
  server.ws.on('connection', connect)
  server.ws.on('sleek:map', map)
  const bin = path.join(root, 'node_modules', '.bin', 'sleekstack')
  const session = randomUUID()
  let snapshot = { session, revision: -1, findings: [] as Diagnostic[] }
  let revision = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let child: ChildProcess | undefined
  let stopped = false
  const check = () => {
    timer = undefined
    if (child || stopped) return
    const active = revision
    child = execFile(bin, ['check', '--json'], { cwd: root, maxBuffer: 64 * 1024 * 1024 }, (error, stdout) => {
      child = undefined
      if (stopped) return
      if (active !== revision) {
        if (!timer) check()
        return
      }
      try {
        if (error && error.code !== 1) throw error
        const report = JSON.parse(stdout)
        const findings = diagnosticsOf(report, root)
        if (report.ok !== (findings.length === 0)) throw new Error('Inconsistent check result')
        snapshot = { session, revision: active, findings }
      } catch (cause) {
        server.config.logger.error('sleekstack check failed: ' + String(cause))
        return
      }
      server.ws.send('sleek:checks', snapshot)
    })
  }
  const later = (file: string) => {
    if (!/\.[cm]?[jt]sx?$/.test(file) || file.includes('/node_modules/')) return
    revision++
    clearTimeout(timer)
    timer = setTimeout(check, 300)
  }
  const greet = (request: { token?: number } | undefined, client: WebSocketClient) => {
    client.send(
      'sleek:checks',
      Number.isSafeInteger(request?.token) ? { ...snapshot, token: request?.token } : snapshot,
    )
  }
  const edits = ['change', 'add', 'unlink'] as const
  server.ws.on('sleek:checks:ready', greet)
  if (fs.existsSync(bin)) {
    for (const event of edits) server.watcher.on(event, later)
    check()
  }
  return () => {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    child?.kill()
    for (const event of edits) server.watcher.off(event, later)
    server.ws.off('sleek:checks:ready', greet)
    server.ws.off('connection', connect)
    server.ws.off('sleek:map', map)
    if (hooks[DEV_ERROR_PAGE] === page) delete hooks[DEV_ERROR_PAGE]
  }
}
