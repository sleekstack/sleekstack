/// <reference path="./parse-srcset.d.ts" />
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { parse, serialize, type DefaultTreeAdapterMap } from 'parse5'
import parseSrcset from 'parse-srcset'
import postcss from 'postcss'
import valueParser from 'postcss-value-parser'

type Element = DefaultTreeAdapterMap['element']
type Failure = 'private' | 'missing-asset' | 'render-failed' | 'write-failed' | 'invalidated' | 'batch-aborted'
type Omission =
  | { path: string; status: 'unsupported'; reason: 'guarded' | 'dynamic' | 'unknown' | 'query' | 'unprepared' }
  | { path: string; status: 'incomplete'; reason: Failure }
type Result = (Omission & { assets?: never }) | { path: string; status: 'complete'; file: string; assets: string[] }
type Source = {
  pages: readonly (Omission | { path: string; status: 'prepared'; neutralPath: string; body: string })[]
  asset: (url: string) => Promise<Response>
  publish: (paths: readonly string[], rename: () => boolean) => Promise<readonly string[] | 'write-failed'>
}
class PrivateSource extends Error {}
function deny(): never {
  throw new PrivateSource()
}
const failure = (error: unknown) => (error instanceof PrivateSource ? 'private' : 'missing-asset')
const segments = (path: string) =>
  path === '/'
    ? []
    : path
        .slice(1)
        .split('/')
        .map((raw) => {
          const part = decodeURIComponent(raw)
          if (!part || part.startsWith('.') || /[\\/%?#\x00-\x1f\x7f]/.test(part) || /[. ]$/.test(part)) deny()
          return part
        })
const sensitiveQuery = (url: URL) =>
  [...url.searchParams.keys()].some((key) =>
    /signature|token|secret|auth|credential|password|session|^sig$|^key$/i.test(key),
  )
const absent = (path: string) => !fs.lstatSync(path, { throwIfNoEntry: false })
function noLinks(path: string) {
  for (let p = path; dirname(p) !== p; p = dirname(p))
    if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) deny()
}
export function selection(cwd: string, args: readonly string[]) {
  const [a, origin, b, target, ...paths] = args
  if (
    a !== '--origin' ||
    b !== '--out' ||
    !origin ||
    !target ||
    target.startsWith('-') ||
    !paths.length ||
    !/^https?:\/\//.test(origin) ||
    new URL(origin).origin !== origin
  )
    deny()
  const out = resolve(cwd, target)
  const client = join(cwd, 'dist/client')
  if (!absent(out) || [client, join(cwd, 'dist/server')].some((dir) => out.startsWith(dir + sep))) deny()
  noLinks(out)
  const files = new Map<string, string>()
  const used = new Set<string>()
  for (const path of paths) {
    const url = new URL(path, origin)
    if (
      !/^\/(?!\/)/.test(path) ||
      /[#\\\s]/.test(path) ||
      url.origin !== origin ||
      (path.includes('?') && !url.search) ||
      sensitiveQuery(url)
    )
      deny()
    const parts = segments(path.split('?')[0]!)
    if (parts.some((s) => s.toLowerCase() === 'index.html') || parts[0]?.toLowerCase() === '_assets') deny()
    const file = [...parts, 'index.html'].join('/')
    const key = file.normalize().toLowerCase()
    if (!path.includes('?')) {
      if (used.has(key)) deny()
      used.add(key)
    }
    files.set(path, file)
  }
  return { origin, out, paths, files, client }
}
type Selection = ReturnType<typeof selection>

type ProductionEntry = {
  document: string
  inDocument: (response: Response, template: string) => Response
  app: {
    fetch: (request: Request) => Promise<Response>
    prepareExport: (
      origin: string,
      paths: readonly string[],
    ) => Promise<{
      pages: readonly (Omission | { path: string; status: 'prepared'; neutralPath: string; response: Response })[]
      publish: Source['publish']
    }>
  }
}
export async function exportBuild(config: Selection) {
  const entry = join(config.client, '../server/export.js')
  const index = join(config.client, 'index.html')
  noLinks(entry)
  noLinks(index)
  const { app, inDocument, document }: ProductionEntry = await import(pathToFileURL(entry).href)
  if (!document.includes('<div id="app"></div>') || document !== fs.readFileSync(index, 'utf8')) deny()
  const { pages, publish } = await app.prepareExport(config.origin, config.paths)
  return snapshot(config, {
    publish,
    asset: (url) => app.fetch(new Request(url)),
    pages: await Promise.all(
      pages.map(async (page) => {
        if (page.status !== 'prepared') return page
        const { response, ...rest } = page
        return { ...rest, body: await inDocument(response, document).text() }
      }),
    ),
  })
}
type Asset = { sourceUrl: string; file: string; deps: Set<string>; bytes?: Uint8Array; error?: Failure }
type Rewrite = (raw: string) => string
const css = (input: string, rewrite: Rewrite) => {
  const tree = postcss.parse(input)
  function value(raw: string, imported = false) {
    const parsed = valueParser(raw)
    parsed.walk((node) => {
      if (node.type === 'function' && node.value.toLowerCase() === 'url') {
        const arg = node.nodes.find((n) => n.type === 'word' || n.type === 'string')
        if (!arg || /\\/.test(arg.value)) deny()
        arg.value = rewrite(arg.value)
        return false
      }
      if (imported && node === parsed.nodes[0] && node.type === 'string') node.value = rewrite(node.value)
    })
    return parsed.toString()
  }
  tree.walkDecls((decl) => {
    decl.value = value(decl.value)
  })
  tree.walkAtRules(/^import$/i, (rule) => {
    rule.params = value(rule.params, true)
  })
  tree.walkComments((comment) => {
    if (/sourceMappingURL/i.test(comment.text)) comment.remove()
  })
  return tree.toString()
}
const attr = (el: Element, key: string) => el.attrs.find((a) => a.name === key)?.value
function documentOf(body: string, rewrite: Rewrite) {
  if (/draft-covers\/|article-images\/|[?&](?:signature|token|x-amz-signature)=/i.test(body)) deny()
  const tree = parse(body)
  const anchors: Element[] = []
  function visit(parent: DefaultTreeAdapterMap['parentNode']) {
    for (const el of [...parent.childNodes]) {
      if (!('tagName' in el)) continue
      const tag = el.tagName
      const rel = attr(el, 'rel') ?? ''
      if (
        (tag === 'script' &&
          !(attr(el, 'type') === 'application/json' && attr(el, 'data-sleek-hydrate') !== undefined)) ||
        ['base', 'iframe', 'object', 'embed'].includes(tag) ||
        (tag === 'meta' && attr(el, 'http-equiv')?.toLowerCase() === 'refresh') ||
        (tag === 'link' && (/modulepreload|prefetch/i.test(rel) || attr(el, 'as') === 'script'))
      ) {
        parent.childNodes.splice(parent.childNodes.indexOf(el), 1)
        continue
      }
      if (tag === 'script') {
        const text = el.childNodes[0]
        if (!text || !('value' in text)) deny()
        const { v, transfer } = JSON.parse(text.value)
        if (v !== 1 || !transfer || typeof transfer !== 'object') deny()
        text.value = JSON.stringify({ v, transfer: { loaders: transfer.loaders ?? {} } }).replaceAll('<', '\\u003c')
      }
      if (tag === 'form' && attr(el, 'action') === '/language') {
        const children = el.childNodes.filter((n): n is Element => 'tagName' in n)
        const button = children.find((n) => n.tagName === 'button')
        const field = (key: string) => children.find((n) => attr(n, 'name') === key)
        const locale = field('locale'),
          destination = field('returnTo')
        if (button && locale && destination) {
          const to = attr(destination, 'value') ?? '/'
          const href = attr(locale, 'value') === 'de' ? '/de' + (to === '/' ? '' : to) : to
          el.tagName = el.nodeName = 'a'
          el.attrs = [...button.attrs, { name: 'href', value: href }]
          el.childNodes = button.childNodes
        }
      }
      if (el.tagName === 'a') anchors.push(el)
      el.attrs = el.attrs.filter((a) => !/^on|^ping$|^srcdoc$/.test(a.name) && !/^\s*javascript:/i.test(a.value))
      for (const a of el.attrs) {
        if (a.name === 'style') a.value = css(a.value, rewrite)
        if (a.name === 'srcset' || a.name === 'imagesrcset') {
          // parse-srcset logs malformed candidates, including their full URL, to stdout.
          const log = console.log
          let candidates: ReturnType<typeof parseSrcset>
          try {
            console.log = deny
            candidates = parseSrcset(a.value)
          } finally {
            console.log = log
          }
          a.value = candidates
            .map((c) =>
              [rewrite(c.url), c.w && `${c.w}w`, c.h && `${c.h}h`, c.d && `${c.d}x`].filter(Boolean).join(' '),
            )
            .join(', ')
        }
        if (
          ['src', 'poster', 'background'].includes(a.name) ||
          (a.name === 'href' &&
            (tag === 'image' || tag === 'use' || (tag === 'link' && /stylesheet|icon|manifest|preload/i.test(rel))))
        )
          a.value = rewrite(a.value)
      }
      if (tag === 'style') for (const text of el.childNodes) if ('value' in text) text.value = css(text.value, rewrite)
      visit(el)
    }
  }
  visit(tree)
  return (base: string, links: Map<string, string>) => {
    for (const el of anchors) {
      const a = el.attrs.find((a) => a.name === 'href')
      if (!a) continue
      const url = new URL(a.value, base)
      const href = links.get(url.origin + url.pathname)
      if (href && !url.search) a.value = href + url.hash
    }
    return serialize(tree)
  }
}

function graph({ client, origin }: Selection, asset: Source['asset']) {
  const nodes = new Map<string, Asset>()
  const reference =
    (base: string, deps: Set<string>): Rewrite =>
    (raw) => {
      if (raw.startsWith('#') || /^data:image\//i.test(raw) || /^data:font\//i.test(raw)) return raw
      if (/\\|%(?:2f|5c|25|2e)/i.test(raw)) deny()
      const u = new URL(raw, base)
      if (!/^https?:$/.test(u.protocol) || u.username || u.password || sensitiveQuery(u)) deny()
      if (u.origin !== origin) return raw
      const parts = segments(u.pathname)
      if (u.pathname !== encodeURI('/' + parts.join('/'))) deny()
      const path = '/' + parts.join('/')
      if (u.search && !/^\?w=[1-9]\d*$/.test(u.search)) deny()
      if (
        !/^\/(?:_sleek\/(?:fonts\.css|touch-\d+-[a-f0-9]+\.png)|manifest\.webmanifest|uploads\/avatars\/[\w-]+\.(?:png|jpg|gif|webp)|(?:(?:assets|fonts)\/(?:[\w.-]+\/)*)?[\w.-]+\.(?:css|png|jpg|jpeg|gif|webp|avif|svg|ico|woff2?|ttf|otf|webmanifest))$/i.test(
          path,
        )
      )
        deny()
      const sourceUrl = u.origin + u.pathname + u.search
      const file = '_assets/' + createHash('sha256').update(sourceUrl).digest('hex') + extname(path)
      deps.add(sourceUrl)
      if (!nodes.has(sourceUrl)) nodes.set(sourceUrl, { sourceUrl, file, deps: new Set() })
      return '/' + file + u.hash
    }
  async function load(node: Asset) {
    const url = new URL(node.sourceUrl)
    const rewrite = reference(node.sourceUrl, node.deps)
    const path = join(client, ...segments(url.pathname))
    noLinks(path)
    let bytes: Uint8Array
    if (url.pathname === '/manifest.webmanifest' || url.pathname.startsWith('/uploads/avatars/')) {
      const res = await asset(node.sourceUrl)
      if (res.status === 404) throw Error('missing')
      const type = res.headers.get('content-type') ?? ''
      if (
        res.status !== 200 ||
        res.redirected ||
        res.headers.has('set-cookie') ||
        /private|no-store/i.test(res.headers.get('cache-control') ?? '') ||
        !(
          url.pathname === '/manifest.webmanifest'
            ? /^application\/(manifest\+)?json\b/
            : /^image\/(png|jpeg|gif|webp)\b/
        ).test(type)
      )
        deny()
      bytes = new Uint8Array(await res.arrayBuffer())
    } else bytes = fs.readFileSync(path)
    const text = () => new TextDecoder().decode(bytes)
    if (/\.css$/i.test(path)) bytes = new TextEncoder().encode(css(text(), rewrite))
    if (/\.webmanifest$/i.test(path)) {
      const manifest = JSON.parse(text())
      for (const icon of [
        ...(manifest.icons ?? []),
        ...(manifest.screenshots ?? []),
        ...(manifest.shortcuts ?? []).flatMap((s: { icons?: unknown[] }) => s.icons ?? []),
      ])
        icon.src = rewrite(icon.src)
      bytes = new TextEncoder().encode(JSON.stringify(manifest))
    }
    node.bytes = bytes
  }
  // Register before loading. A cycle then adds an edge, never a recursive fetch.
  const closure = async (deps: Set<string>) => {
    const files = new Map<string, Uint8Array>()
    for (const key of deps) {
      const node = nodes.get(key)!
      if (!node.bytes && !node.error) {
        try {
          await load(node)
        } catch (e) {
          node.error = failure(e)
        }
      }
      if (node.error === 'private') deny()
      if (node.error) throw new Error('Missing asset')
      files.set(node.file, node.bytes!)
      for (const child of node.deps) deps.add(child)
    }
    return files
  }
  return { reference, closure }
}

export async function snapshot(config: Selection, source: Source): Promise<Result[]> {
  const { out, files, origin } = config
  const { reference, closure } = graph(config, source.asset)
  const results: Result[] = []
  const docs = []
  const assets = new Map<string, Uint8Array>()
  const links = new Map<string, string>()
  for (const page of source.pages) {
    if (page.status !== 'prepared') {
      results.push(page)
      continue
    }
    const { path, neutralPath } = page
    try {
      const deps = new Set<string>()
      const base = new URL(path, origin).href
      const render = documentOf(page.body, reference(base, deps))
      const needed = await closure(deps)
      for (const [name, bytes] of needed) assets.set(name, bytes)
      const file = files.get(path)!
      docs.push({ path, neutralPath, file, render, base, index: results.length, assets: [...needed.keys()] })
      links.set(base, path === '/' ? '/' : path + '/')
      results.push({ path, status: 'incomplete', reason: 'write-failed' })
    } catch (error) {
      results.push({ path, status: 'incomplete', reason: failure(error) })
    }
  }
  if (!docs.length) return results
  let stage: string | undefined
  try {
    noLinks(out)
    fs.mkdirSync(dirname(out), { recursive: true })
    stage = fs.mkdtempSync(join(dirname(out), '.snapshot-'))
    const write = (name: string, data: Uint8Array | string) => {
      const target = join(stage!, name)
      fs.mkdirSync(dirname(target), { recursive: true })
      fs.writeFileSync(target, data, { flag: 'wx' })
    }
    for (const [name, bytes] of assets) write(name, bytes)
    for (const doc of docs) write(doc.file, doc.render(doc.base, links))
    const changed = await source.publish(
      docs.map((d) => d.path),
      () => {
        noLinks(out)
        if (!absent(out)) return false
        try {
          fs.renameSync(stage!, out)
          stage = undefined
          return true
        } catch {
          return false
        }
      },
    )
    if (changed !== 'write-failed')
      for (const { path, file, assets, index, neutralPath } of docs) {
        if (changed.length)
          results[index] = {
            path,
            status: 'incomplete',
            reason: changed.includes('page:' + neutralPath) ? 'invalidated' : 'batch-aborted',
          }
        else if (!stage) results[index] = { path, status: 'complete', file, assets }
      }
  } catch {
    /* Staged results remain write-failed. */
  } finally {
    if (stage) fs.rmSync(stage, { recursive: true, force: true })
  }
  return results
}
