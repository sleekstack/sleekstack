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
  readonly reason: 'not-multipart' | 'missing' | 'too-large' | 'wrong-type'
}> {}

/** The options of `readUpload`. */
export interface UploadOptions {
  /** The form field holding the file. Default `file`. */
  readonly field?: string
  /** The largest file, in bytes. */
  readonly maxSize: number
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

/** The request body, read up to `limit` bytes: `undefined` past it. */
const readLimited = async (request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | undefined> => {
  if (Number(request.headers.get('content-length') ?? 0) > limit) return undefined
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength
    if (size > limit) return undefined
    chunks.push(chunk)
  }
  return new Uint8Array(Buffer.concat(chunks))
}

// The multipart framing around the file: room for the boundaries and the other small fields.
const FRAMING = 64 * 1024

/**
 * The file in `request`'s `multipart/form-data` body, at `field`: refused with `UploadError` when the body is not
 * multipart, has no file there, is over `maxSize`, or its bytes show a type outside `types`. The body is read once,
 * never past `maxSize` and the framing, so a Controller that reads it declares no `body`.
 */
export const readUpload = (request: Request, options: UploadOptions): Effect.Effect<Upload, UploadError> =>
  Effect.gen(function* () {
    const contentType = request.headers.get('content-type') ?? ''
    if (!contentType.toLowerCase().startsWith('multipart/form-data'))
      return yield* new UploadError({ reason: 'not-multipart' })
    const body = yield* Effect.promise(() => readLimited(request, options.maxSize + FRAMING))
    if (!body) return yield* new UploadError({ reason: 'too-large' })
    const form = yield* Effect.tryPromise({
      try: () => new Response(body, { headers: { 'content-type': contentType } }).formData(),
      catch: () => new UploadError({ reason: 'not-multipart' }),
    })
    const file = form.get(options.field ?? 'file')
    if (!(file instanceof File)) return yield* new UploadError({ reason: 'missing' })
    if (file.size > options.maxSize) return yield* new UploadError({ reason: 'too-large' })
    const data = new Uint8Array(yield* Effect.promise(() => file.arrayBuffer()))
    const [type, extension] = sniff(data)
    if (!options.types.includes(type)) return yield* new UploadError({ reason: 'wrong-type' })
    return { name: file.name, type, extension, data }
  })
