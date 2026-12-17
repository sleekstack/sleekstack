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
    reasons: Schema.optional(Schema.Record(Schema.String, Schema.Literals(['blank', 'taken']))),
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

const blankMessage = "can't be blank"
export const requiredText = Schema.String.check(Schema.isPattern(/\S/, { message: blankMessage }))

/** Keep field messages and the reason codes used by localized forms on both sides of the request. */
export function validationError(error: Schema.SchemaError) {
  const errors = fieldErrors(error)
  const blank = Object.keys(errors).filter((key) => errors[key].includes(blankMessage))
  return new ValidationError({ errors, reasons: Object.fromEntries(blank.map((key) => [key, 'blank' as const])) })
}

export function validateFields<S extends Schema.Top>(schema: S) {
  const decode = Schema.decodeEffect(schema, { errors: 'all' })
  return (input: S['Encoded']) => Effect.mapError(decode(input), validationError)
}
