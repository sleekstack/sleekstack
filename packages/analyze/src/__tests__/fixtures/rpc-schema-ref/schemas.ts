import { Schema } from 'effect'

export const Name = Schema.NonEmptyString
export const User = Schema.Struct({ name: Name })
export const Anything = Schema.Unknown
export const Nothing = Schema.Never
// The way a module names a Schema's type for its own code.
export type UserType = typeof User.Type
