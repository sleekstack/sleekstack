import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { Resolver } from 'node:dns/promises'
import type { IncomingHttpHeaders } from 'node:http'
import { get, type RequestOptions } from 'node:https'
import { isIP } from 'node:net'
import { Data, Effect } from 'effect'
import ipaddr from 'ipaddr.js'
import { imageWidth } from './storage.js'

/** The configured policy or requested destination is not permitted. */
export class RemoteDenied extends Data.TaggedError('RemoteDenied') {}
/** The request exceeded a time or resource limit. */
export class RemoteLimit extends Data.TaggedError('RemoteLimit')<{ readonly deadline: boolean }> {}
/** The provider returned an unsupported or unreadable image. */
export class RemoteInvalid extends Data.TaggedError('RemoteInvalid') {}
/** The provider could not supply an image. */
export class RemoteUnavailable extends Data.TaggedError('RemoteUnavailable') {}
type Failure = RemoteDenied | RemoteLimit | RemoteInvalid | RemoteUnavailable

/** Clock, name resolution, transport and decoder used for remote image requests. */
export interface RemoteImageIO {
  now(): number
  resolve(host: string, signal: AbortSignal): Promise<string[]>
  request(
    options: RequestOptions,
    signal: AbortSignal,
  ): Promise<{
    status: number
    headers: IncomingHttpHeaders
    body: AsyncIterable<Uint8Array> | Iterable<Uint8Array>
    readonly received?: number
    close(): void
  }>
  decode(bytes: Uint8Array, width: number, pixels: number, signal: AbortSignal): Promise<Uint8Array>
}

const checkedURL = (value: string, base?: URL) => {
  if (!value || /[\x00-\x20\x7f\\#]/.test(value) || /^\/{3}/.test(value)) throw new RemoteDenied()
  const authority = /^(?:https:)?\/\/([^/?#]+)/i.exec(value)?.[1]
  if ((!base || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)) && !authority) throw new RemoteDenied()
  if (authority?.includes('@') || authority?.endsWith(':')) throw new RemoteDenied()
  const url = URL.parse(value, base)
  if (!url || url.protocol !== 'https:' || url.port === '0' || url.username || url.password) throw new RemoteDenied()
  const name = url.hostname.replace(/\.$/, '')
  if (
    !name.startsWith('[') &&
    (name.length > 253 || !name.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))
  )
    throw new RemoteDenied()
  return url
}

/** Validates exact HTTPS origins and positive limits. An empty list disables retrieval. */
export const remoteImagePolicy = ({
  origins,
  maxBytes = 2097152,
  maxPixels = 4000000,
  timeoutMs = 3000,
}: {
  origins: readonly string[]
  maxBytes?: number
  maxPixels?: number
  timeoutMs?: number
}) => {
  if (![maxBytes, maxPixels, timeoutMs].every((n) => Number.isSafeInteger(n) && n > 0)) throw new RemoteDenied()
  const approved = new Set(
    origins.map((value) => {
      if (!/^https:\/\/[^/?#]+\/?$/i.test(value)) throw new RemoteDenied()
      return checkedURL(value).origin
    }),
  )
  return Object.freeze({
    enabled: approved.size > 0,
    allows: (origin: string) => approved.has(origin),
    maxBytes,
    maxPixels,
    timeoutMs,
  })
}
/** Validated origin permissions and byte, pixel and time limits. */
export type RemoteImagePolicy = ReturnType<typeof remoteImagePolicy>

const excluded = ['2001::/23', '3fff::/20'].map((cidr) => ipaddr.parseCIDR(cidr))
const globalV6 = ipaddr.parseCIDR('2000::/3')
const publicAddress = (address: string) => {
  if (!isIP(address) || address.includes('%')) return false
  const ip = ipaddr.parse(address)
  return (
    ip.range() === 'unicast' &&
    (ip.kind() === 'ipv4' || (ip.match(globalV6) && !excluded.some((range) => ip.match(range))))
  )
}

const resolve: RemoteImageIO['resolve'] = async (host, signal) => {
  const resolver = new Resolver({ tries: 1 })
  const cancel = () => resolver.cancel()
  signal.addEventListener('abort', cancel, { once: true })
  const absent = (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENODATA') return []
    throw error
  }
  try {
    const [v4, v6] = await Promise.all([resolver.resolve4(host).catch(absent), resolver.resolve6(host).catch(absent)])
    return [...v4, ...v6]
  } finally {
    cancel()
    signal.removeEventListener('abort', cancel)
  }
}

const request: RemoteImageIO['request'] = (options, signal) =>
  new Promise((resolve, reject) => {
    const req = get({ ...options, signal }, (response) => {
      resolve({
        status: response.statusCode ?? 0,
        headers: response.headers,
        body: response,
        get received() {
          return response.readableLength
        },
        close: () => response.destroy(),
      })
    })
    req.once('error', reject)
  })

let active = 0
const decode: RemoteImageIO['decode'] = async (bytes, width, pixels, signal) => {
  if (active >= 2 || signal.aborted) throw new RemoteUnavailable()
  const entry = createRequire(import.meta.url).resolve('@sleekstack/storage/remote-decode')
  active++
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      const child = spawn(process.execPath, [entry, String(width), String(pixels)], {
        // On thence, `process.execPath` runs a plain file only with this set.
        env: { BUN_BE_BUN: '1' },
        stdio: ['pipe', 'pipe', 'ignore'],
      })
      const chunks: Buffer[] = []
      const kill = () => {
        child.kill('SIGKILL')
      }
      signal.addEventListener('abort', kill, { once: true })
      let failed = false
      const fail = () => {
        failed = true
        kill()
      }
      child.once('error', fail)
      child.stdin.once('error', fail)
      child.stdout.once('error', fail)
      child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
      child.once('close', (code) => {
        signal.removeEventListener('abort', kill)
        if (failed || signal.aborted) reject(new RemoteUnavailable())
        else if (code === 2) reject(new RemoteInvalid())
        else if (code !== 0 || !chunks.length) reject(new RemoteUnavailable())
        else resolve(Buffer.concat(chunks))
      })
      child.stdin.end(bytes)
    })
  } finally {
    active--
  }
}

/** Node implementation of remote image retrieval with an isolated decoder. */
export const remoteImageIO: RemoteImageIO = { now: () => performance.now(), resolve, request, decode }

const redirects = new Set([301, 302, 303, 307, 308])
const retrieve = async (
  source: string,
  width: number,
  policy: RemoteImagePolicy,
  io: RemoteImageIO,
  signal: AbortSignal,
  check: () => void,
) => {
  let remaining = policy.maxBytes
  const charge = (bytes: number) => {
    check()
    remaining -= bytes
    if (remaining < 0) throw new RemoteLimit({ deadline: false })
  }
  let url = checkedURL(source)
  const visited = new Set<string>()
  while (true) {
    check()
    if (!policy.allows(url.origin) || visited.has(url.href) || visited.size > 3) throw new RemoteDenied()
    visited.add(url.href)
    const host = url.hostname.replace(/^\[|\]$/g, '')
    const literal = isIP(host)
    const addresses = literal ? [host] : await io.resolve(host, signal)
    check()
    if (!addresses.length || !addresses.every(publicAddress)) throw new RemoteDenied()
    // Dial the checked IP directly. Only Host and TLS use the approved name.
    const response = await io.request(
      {
        hostname: addresses[0],
        port: url.port || 443,
        servername: literal ? '' : host,
        rejectUnauthorized: true,
        agent: false,
        method: 'GET',
        path: url.pathname + url.search,
        headers: {
          host: url.host,
          accept: 'image/png, image/jpeg, image/gif, image/webp',
          'accept-encoding': 'identity',
        },
      },
      signal,
    )
    try {
      check()
      const length = response.headers['content-length']
      if (length !== undefined && !/^\d+$/.test(length)) throw new RemoteInvalid()
      if (length !== undefined && Number(length) > remaining) throw new RemoteLimit({ deadline: false })
      if (redirects.has(response.status)) {
        charge(response.received ?? 0)
        if (!remaining) throw new RemoteLimit({ deadline: false })
        url = checkedURL(response.headers.location ?? '', url)
        continue
      }
      if (response.status !== 200) throw new RemoteUnavailable()
      const encoding = response.headers['content-encoding']
      if (encoding !== undefined && encoding.toLowerCase() !== 'identity') throw new RemoteInvalid()
      const chunks: Uint8Array[] = []
      const initial = remaining
      for await (const chunk of response.body) {
        charge(chunk.byteLength)
        chunks.push(chunk)
      }
      if (initial === remaining || (length !== undefined && Number(length) !== initial - remaining))
        throw new RemoteInvalid()
      const bytes = Buffer.concat(chunks)
      check()
      const result = await io.decode(bytes, imageWidth(width), policy.maxPixels, signal)
      check()
      return result
    } finally {
      response.close()
    }
  }
}

/** Fetches only an approved public image. The deadline covers all hops and the decoder's output. */
export const resizeRemoteImage = (
  source: string,
  width: number,
  policy: RemoteImagePolicy,
  io: RemoteImageIO = remoteImageIO,
  reader?: AbortSignal,
) =>
  Effect.callback<Uint8Array, Failure>((resume, interrupted) => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, interrupted, ...(reader ? [reader] : [])])
    const stop = () => controller.abort()
    const deadline = io.now() + policy.timeoutMs
    const check = () => {
      if (io.now() >= deadline) throw new RemoteLimit({ deadline: true })
      if (signal.aborted) throw new RemoteUnavailable()
    }
    let timer: ReturnType<typeof setTimeout>
    const arm = () => {
      const left = deadline - io.now()
      if (left <= 0) stop()
      else timer = setTimeout(arm, Math.min(Math.ceil(left), 2147483647))
    }
    arm()
    const done = retrieve(source, width, policy, io, signal, check)
      .then(
        (bytes) => Effect.succeed(bytes),
        (error) =>
          Effect.fail(
            controller.signal.aborted || io.now() >= deadline
              ? new RemoteLimit({ deadline: true })
              : error instanceof RemoteDenied || error instanceof RemoteInvalid || error instanceof RemoteLimit
                ? error
                : new RemoteUnavailable(),
          ),
      )
      .finally(() => {
        clearTimeout(timer)
        stop()
      })
    void done.then(resume)
    return Effect.promise(() => done)
  })
