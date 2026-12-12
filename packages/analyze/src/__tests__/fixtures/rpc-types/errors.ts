import { Data, Schema } from 'effect'

export class Missing extends Data.TaggedError('Missing') {}
export class Invalid extends Schema.TaggedError<Invalid>()('Invalid', {
  errors: Schema.Record(Schema.String, Schema.Array(Schema.String)),
}) {}
export class NameTaken extends Data.TaggedError('NameTaken')<{ readonly name: string; readonly at?: number }> {}
export class Gone extends Schema.TaggedError<Gone>()('Gone', {}) {}
