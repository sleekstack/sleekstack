import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import { constants, createGzip } from 'node:zlib'

/** How `start` delivers answers: `etag` for complete JSON and XML answers, `compress` with gzip. Both default true. */
export interface DeliveryOptions {
  readonly etag?: boolean
  readonly compress?: boolean
}

// Text a client can decompress cheaply; images and fonts are compressed already.
const compressible = /^(text\/|application\/(json|javascript|xml|atom\+xml|manifest\+json|ld\+json)|image\/svg\+xml)/
// Complete answers whose bytes a validator can name: an HTML page may still be streaming.
const validated = /^application\/(json|xml|atom\+xml|manifest\+json)|^text\/(plain|xml)/
const MIN_SIZE = 1024

const typeOf = (response: Response) => response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? ''

/** Whether `If-None-Match` names `etag`, compared weakly as RFC 9110 asks for a GET. */
const matches = (header: string | null, etag: string) =>
  header !== null &&
  (header.trim() === '*' ||
    header.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag.replace(/^W\//, '')))

const withVary = (headers: Headers, value: string) => {
  const vary = headers.get('vary')
  if (!vary) headers.set('vary', value)
  else if (
    !vary
      .toLowerCase()
      .split(',')
      .some((v) => v.trim() === value.toLowerCase())
  )
    headers.set('vary', `${vary}, ${value}`)
}

/**
 * `response` as delivered to `request`: a successful `GET` or `HEAD` of a complete JSON or XML answer gets a weak
 * `ETag` of its bytes and answers `304` without a body when `If-None-Match` names it; a compressible answer over 1 KiB
 * is sent with gzip when the client accepts it. `Cache-Control` and every other header stay as the app set them, so a
 * private page stays `private, no-store`.
 */
export const deliver = async (
  request: Request,
  response: Response,
  options: DeliveryOptions = {},
): Promise<Response> => {
  if ((request.method !== 'GET' && request.method !== 'HEAD') || response.status !== 200 || !response.body)
    return response
  const type = typeOf(response)
  let answer = response
  let size: number | undefined
  if (options.etag !== false && validated.test(type) && !response.headers.has('etag')) {
    const bytes = new Uint8Array(await response.arrayBuffer())
    // Weak, since the gzip and plain forms of the answer share it.
    const etag = `W/"${createHash('sha256').update(bytes).digest('base64url').slice(0, 27)}"`
    const headers = new Headers(response.headers)
    headers.set('etag', etag)
    if (matches(request.headers.get('if-none-match'), etag)) {
      for (const name of ['content-type', 'content-length']) headers.delete(name)
      return new Response(null, { status: 304, headers })
    }
    size = bytes.byteLength
    answer = new Response(bytes, { status: response.status, statusText: response.statusText, headers })
  }
  const encodings = request.headers.get('accept-encoding') ?? ''
  if (
    options.compress === false ||
    !compressible.test(type) ||
    // A live event stream stays plain: a closed client must end its subscription at once.
    type === 'text/event-stream' ||
    answer.headers.has('content-encoding') ||
    !/\bgzip\b/.test(encodings) ||
    (size ?? Number(answer.headers.get('content-length') ?? MIN_SIZE)) < MIN_SIZE
  )
    return answer
  const headers = new Headers(answer.headers)
  headers.set('content-encoding', 'gzip')
  headers.delete('content-length')
  withVary(headers, 'Accept-Encoding')
  // Each chunk is flushed as it comes, so a streamed page still arrives in parts.
  const gzip = createGzip({ flush: constants.Z_SYNC_FLUSH })
  const body = Readable.toWeb(Readable.fromWeb(answer.body! as never).pipe(gzip)) as ReadableStream<Uint8Array>
  return new Response(body, {
    status: answer.status,
    statusText: answer.statusText,
    headers,
  })
}
