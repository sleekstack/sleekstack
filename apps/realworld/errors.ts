import { Effect, Schema } from 'effect'

/** Field errors keyed by field name, as the RealWorld `{errors: {...}}` body carries them. */
const Messages = Schema.Array(Schema.String)
const FieldErrors = Schema.Record(Schema.String, Messages)
const ArticleErrors = Schema.Struct({ errors: Schema.Struct({ article: Messages }) })

/** The public article responses. Defaults supplies the request-specific fields and messages. */
export const articleErrors = {
  Unauthorized: {
    status: 401,
    description: 'errors.token lists why the token is missing or invalid.',
    schema: Schema.Struct({ errors: Schema.Struct({ token: Messages }) }),
    messages: (hasToken: boolean) => ({ token: [hasToken ? 'is invalid' : 'is missing'] }),
  },
  Forbidden: {
    status: 403,
    description: 'errors.article lists the ownership error: is not yours.',
    schema: ArticleErrors,
  },
  NotFound: {
    status: 404,
    description: 'errors.article lists not found. Stop the lookup for this slug.',
    schema: ArticleErrors,
    messages: (resource: string) => ({ [resource]: ['not found'] }),
  },
  ValidationError: {
    status: 422,
    description: 'errors maps field names to message lists. Correct the named field, for example title, and retry.',
    schema: Schema.Struct({ errors: FieldErrors }),
  },
}

/** The input breaks a rule (blank field, taken email or username): REST 422. */
export class ValidationError extends Schema.TaggedError<ValidationError>()('ValidationError', {
  errors: FieldErrors,
  reasons: Schema.optional(Schema.Record(Schema.String, Schema.Literals(['blank', 'taken']))),
}) {}

/** No viewer where one is required, or a bad or expired token: REST 401. */
export class Unauthorized extends Schema.TaggedError<Unauthorized>()('Unauthorized', {}) {}

/** The viewer may not do this (not the author, wrong login): REST 403. */
export class Forbidden extends Schema.TaggedError<Forbidden>()('Forbidden', { errors: FieldErrors }) {}

/** No such article, comment or profile: REST 404. */
export class NotFound extends Schema.TaggedError<NotFound>()('NotFound', { resource: Schema.String }) {}

/** Fails with `can't be blank` for every field that is empty or whitespace; `fields` holds only the ones required. */
export const requireFields = (fields: Record<string, string | undefined>): Effect.Effect<void, ValidationError> => {
  const blank = Object.keys(fields).filter((k) => !fields[k]?.trim())
  return blank.length
    ? Effect.fail(
        new ValidationError({
          errors: Object.fromEntries(blank.map((k) => [k, ["can't be blank"]])),
          reasons: Object.fromEntries(blank.map((k) => [k, 'blank' as const])),
        }),
      )
    : Effect.void
}
