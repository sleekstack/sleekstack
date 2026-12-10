import { Effect } from 'effect'
import { Unauthorized, ValidationError } from '../../errors'

/**
 * Posts `form` (a file input's form) to the upload Controller at `path`: the stored file's URL, else the server's
 * field errors as a `ValidationError`, so `errorsOf` lists them.
 */
export const upload = (path: string, form: FormData) =>
  Effect.gen(function* () {
    const failed = new ValidationError({ errors: { image: ['could not be uploaded: try again'] } })
    const response = yield* Effect.tryPromise({
      try: () => fetch(path, { method: 'POST', body: form }),
      catch: () => failed,
    })
    const body = yield* Effect.promise(() => response.json().catch(() => ({})))
    if (response.ok) return (body as { url: string }).url
    if (response.status === 401) return yield* new Unauthorized()
    const errors = (body as { errors?: ValidationError['errors'] }).errors
    return yield* errors ? new ValidationError({ errors }) : failed
  })
