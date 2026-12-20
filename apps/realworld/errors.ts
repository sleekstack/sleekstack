import { fieldErrors } from '@sleekstack/record'
import { Effect, Schema } from 'effect'

/** Field errors keyed by field name, as the RealWorld `{errors: {...}}` body carries them. */
const Messages = Schema.Array(Schema.String)
const FieldErrors = Schema.Record(Schema.String, Messages)

/** The REST error bodies by tag; each class's `httpApiStatus` is its status. Defaults supplies the messages. */
export const restErrors = {
  Unauthorized: {
    description: 'errors.token lists why the token is missing or invalid.',
    schema: Schema.Struct({ errors: Schema.Struct({ token: Messages }) }),
    messages: (hasToken: boolean) => ({ token: [hasToken ? 'is invalid' : 'is missing'] }),
  },
  Forbidden: {
    description: 'errors maps the refused resource to why, for example article: is not yours.',
    schema: Schema.Struct({ errors: FieldErrors }),
  },
  NotFound: {
    description: 'errors maps the missing resource to not found, for example article. Stop the lookup.',
    schema: Schema.Struct({ errors: FieldErrors }),
    messages: (resource: string) => ({ [resource]: ['not found'] }),
  },
  ValidationError: {
    description: 'errors maps field names to message lists. Correct the named field, for example title, and retry.',
    schema: Schema.Struct({ errors: FieldErrors }),
  },
}

/** The input breaks a rule (blank field, taken email or username): REST 422. */
export class ValidationError extends Schema.TaggedError<ValidationError>()(
  'ValidationError',
  {
    errors: FieldErrors,
    reasons: Schema.optional(Schema.Record(Schema.String, Schema.Literals(['blank', 'taken', 'invalid']))),
  },
  { httpApiStatus: 422 },
) {}

/** No viewer where one is required, or a bad or expired token: REST 401. */
export class Unauthorized extends Schema.TaggedError<Unauthorized>()('Unauthorized', {}, { httpApiStatus: 401 }) {}

/** The viewer may not do this (not the author, wrong login): REST 403. */
export class Forbidden extends Schema.TaggedError<Forbidden>()(
  'Forbidden',
  { errors: FieldErrors },
  { httpApiStatus: 403 },
) {}

/** No such article, comment or profile: REST 404. */
export class NotFound extends Schema.TaggedError<NotFound>()(
  'NotFound',
  { resource: Schema.String },
  { httpApiStatus: 404 },
) {}

export const articleTitleLimit = 200
export const articleTitleLengthMessage = `must be at most ${articleTitleLimit} characters`

const blankMessage = "can't be blank"
export const requiredText = Schema.String.check(Schema.isPattern(/\S/, { message: blankMessage }))

/** Keep field messages and the reason codes used by localized forms on both sides of the request. */
export function validationError(error: Schema.SchemaError) {
  const errors = fieldErrors(error)
  const reasons: Record<string, 'blank' | 'invalid'> = Object.create(null)
  for (const [field, messages] of Object.entries(errors)) {
    if (messages.includes(blankMessage)) reasons[field] = 'blank'
    else if (field === 'title' && messages.includes(articleTitleLengthMessage)) reasons[field] = 'invalid'
  }
  return new ValidationError({ errors, reasons })
}

export function validateFields<S extends Schema.Top>(schema: S) {
  const decode = Schema.decodeEffect(schema, { errors: 'all' })
  return (input: S['Encoded']) => Effect.mapError(decode(input), validationError)
}

type PureField = Schema.Top & { readonly DecodingServices: never }

/** Validate mapped fields even when an independent Record Type field fails. */
export function validateMappedFields<R extends Readonly<Record<string, PureField>>, M extends Schema.Top>(
  record: Schema.Struct<R>,
  model: M,
  map: (input: Partial<Schema.Struct.Type<R>>) => unknown,
) {
  const read = validateFields(record)
  const decodeModel = Schema.decodeUnknownEffect(model, { errors: 'all' })
  const check = (input: unknown) => Effect.mapError(decodeModel(input), validationError)
  return (input: Schema.Struct.Encoded<R>) =>
    Effect.gen(function* () {
      const decoded = yield* Effect.result(read(input))
      if (decoded._tag === 'Success') {
        yield* check(map(decoded.success))
        return decoded.success
      }
      const error = decoded.failure
      if (Object.hasOwn(error.errors, '')) return yield* error
      const rejected = new Set(Object.keys(error.errors).map((path) => path.split('.')[0]))
      const independent = Schema.Struct(
        Object.fromEntries(Object.entries<PureField>(record.fields).filter(([field]) => !rejected.has(field))),
      )
      const values = yield* Schema.decodeUnknownEffect(independent)(input).pipe(Effect.orDie)
      const checked = yield* Effect.result(check(map(values as Partial<Schema.Struct.Type<R>>)))
      if (checked._tag === 'Success') return yield* error
      const errors = { ...error.errors }
      const reasons = { ...error.reasons }
      for (const [field, messages] of Object.entries(checked.failure.errors)) {
        if (rejected.has(field.split('.')[0])) continue
        errors[field] = messages
        const reason = checked.failure.reasons?.[field]
        if (reason) reasons[field] = reason
      }
      return yield* new ValidationError({ errors, reasons })
    })
}
