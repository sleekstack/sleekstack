import busboy from 'busboy'
import { finished } from 'node:stream/promises'
import { Data, Effect } from 'effect'

/** An uploaded file, its type read from its bytes. */
export interface Upload {
  /** The name the client gave it. */
  readonly name: string
  /** The content type its first bytes show, else `application/octet-stream`. */
  readonly type: string
  /** The extension for that type (`png`), else `bin`. */
  readonly extension: string
  readonly data: Uint8Array
}

/** Why an upload was refused. */
export class UploadError extends Data.TaggedError('UploadError')<{
  readonly reason:
    'not-multipart' | 'missing' | 'empty' | 'duplicate' | 'malformed' | 'file-limit' | 'body-limit' | 'wrong-type'
}> {}

/** The options of `readUpload`. */
export interface UploadOptions {
  /** The form field holding the file. Default `file`. */
  readonly field?: string
  /** The largest file, in bytes. */
  readonly maxSize: number
  readonly bodyLimit?: number
  /** The content types allowed, read from the file's bytes, such as `['image/png', 'image/jpeg']`. */
  readonly types: ReadonlyArray<string>
}

// The types told by their first bytes, with their extension.
const SIGNATURES: ReadonlyArray<readonly [string, string, (b: Uint8Array) => boolean]> = [
  ['image/png', 'png', (b) => [0x89, 0x50, 0x4e, 0x47].every((x, i) => b[i] === x)],
  ['image/jpeg', 'jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/gif', 'gif', (b) => Buffer.from(b.subarray(0, 4)).toString('latin1') === 'GIF8'],
  [
    'image/webp',
    'webp',
    (b) =>
      Buffer.from(b.subarray(0, 4)).toString('latin1') === 'RIFF' &&
      Buffer.from(b.subarray(8, 12)).toString('latin1') === 'WEBP',
  ],
  ['application/pdf', 'pdf', (b) => Buffer.from(b.subarray(0, 5)).toString('latin1') === '%PDF-'],
]

/** The type and extension `data`'s first bytes show. */
export const sniff = (data: Uint8Array): readonly [string, string] => {
  const found = SIGNATURES.find(([, , test]) => test(data))
  return found ? [found[0], found[1]] : ['application/octet-stream', 'bin']
}

/** Upload limits, allowed text fields and admission checks for a multipart request. */
export interface MultipartPolicy<E = never, R = never> extends UploadOptions {
  readonly required: boolean
  readonly admit?: Effect.Effect<void, E, R>
  readonly fields?: readonly string[]
}

const malformed = () => new UploadError({ reason: 'malformed' })

// Undici 7 before 7.30 eagerly encodes FormData even after cancel(), then enqueues into a closed stream.
// Node HTTP bodies from Readable.toWeb are not byte streams, regardless of the client's boundary.
const eagerFormData = (body: ReadableStream<Uint8Array>, contentType: string) => {
  const version = /^7\.(\d+)\./.exec(process.versions.undici ?? '')
  if (
    !version ||
    Number(version[1]) >= 30 ||
    !contentType.startsWith('multipart/form-data; boundary=----formdata-undici-')
  )
    return false
  try {
    body.getReader({ mode: 'byob' }).releaseLock()
    return true
  } catch {
    return false
  }
}

/** Charge an explicit upload up front, or an optional selection before inspecting its bytes. */
export const readMultipart = <E = never, R = never>(
  request: Request,
  policy: MultipartPolicy<E, R>,
): Effect.Effect<{ fields: URLSearchParams; upload: Upload | undefined }, E | UploadError, R> =>
  Effect.gen(function* () {
    const { field = 'file', maxSize, bodyLimit = maxSize + 65536, required, admit = Effect.void } = policy
    if (required) yield* admit
    const contentType = request.headers.get('content-type') ?? ''
    if (!/^multipart\/form-data(?:;|$)/i.test(contentType)) return yield* new UploadError({ reason: 'not-multipart' })
    if (!request.body) return yield* malformed()
    const parser = yield* Effect.try({
      try: () =>
        busboy({
          headers: { 'content-type': contentType },
          limits: {
            // Busboy signals truncation at equality, not on the following byte.
            fileSize: maxSize + 1,
            fieldSize: 65537,
            fields: 64,
            parts: 66,
          },
        }),
      catch: malformed,
    })
    const fields = new URLSearchParams()
    let bytes: Uint8Array | undefined
    let size = 0
    let name: string | undefined
    let seen = false
    let selected = false
    let charged = required
    let error: UploadError | undefined
    const refuse = (reason: UploadError['reason']) => {
      error ??= new UploadError({ reason })
    }
    parser.on('error', () => refuse('malformed'))
    parser.on('partsLimit', () => refuse('malformed'))
    parser.on('fieldsLimit', () => refuse('malformed'))
    parser.on('field', (key, value, info) => {
      if (key === field && value.length) selected = true
      if (
        !key ||
        key.length > 256 ||
        info.valueTruncated ||
        info.nameTruncated ||
        key === field ||
        key.startsWith(`${field}[`) ||
        (policy.fields && !policy.fields.includes(key))
      )
        return refuse('malformed')
      if (fields.has(key)) return refuse('duplicate')
      fields.append(key, value)
    })
    parser.on('file', (key, stream, info) => {
      if (info.filename) selected = true
      if (key !== field) refuse('missing')
      if (seen) refuse('duplicate')
      seen = true
      name = info.filename
      stream.on('limit', () => refuse('file-limit'))
      stream.on('error', () => refuse('malformed'))
      stream.on('data', (chunk: Buffer) => {
        selected = true
        if (error) return
        if (size + chunk.length > maxSize) return refuse('file-limit')
        bytes ??= new Uint8Array(Math.min(maxSize, bodyLimit))
        bytes.set(chunk, size)
        size += chunk.length
      })
    })
    const eager = eagerFormData(request.body, contentType)
    const reader = request.body.getReader()
    const stop = () => {
      if (!eager) void reader.cancel().catch(() => {})
      reader.releaseLock()
    }
    request.signal.addEventListener('abort', stop, { once: true })
    return yield* Effect.gen(function* () {
      if (request.signal.aborted) return yield* malformed()
      let total = 0
      for (;;) {
        const { done, value } = yield* Effect.tryPromise({ try: () => reader.read(), catch: malformed })
        if (request.signal.aborted) return yield* malformed()
        if (done) break
        const remaining = bodyLimit - total
        total += value.byteLength
        // A single chunk can contain both the selection and the first excess byte.
        if (remaining > 0)
          yield* Effect.promise(
            () => new Promise<void>((resolve) => parser.write(value.subarray(0, remaining), () => resolve())),
          )
        if (selected && !charged) {
          charged = true
          yield* admit
        }
        if (total > bodyLimit) return yield* new UploadError({ reason: 'body-limit' })
        if (error) return yield* error
      }
      yield* Effect.tryPromise({ try: () => finished(parser.end()), catch: malformed })
      if (error) return yield* error
      if (!name) {
        if (selected || required) return yield* new UploadError({ reason: 'missing' })
        return { fields, upload: undefined }
      }
      if (!bytes || !size) return yield* new UploadError({ reason: 'empty' })
      const data = bytes.subarray(0, size)
      const [type, extension] = sniff(data)
      if (!policy.types.includes(type)) return yield* new UploadError({ reason: 'wrong-type' })
      return { fields, upload: { name, type, extension, data } }
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          request.signal.removeEventListener('abort', stop)
          parser.destroy()
          stop()
        }),
      ),
    )
  })

/** Reads exactly one required file and refuses additional files or text fields. */
export const readUpload = <E = never, R = never>(
  request: Request,
  options: UploadOptions & { readonly admit?: Effect.Effect<void, E, R> },
): Effect.Effect<Upload, UploadError | E, R> =>
  Effect.map(readMultipart(request, { ...options, required: true, fields: [] }), ({ upload }) => upload!)
