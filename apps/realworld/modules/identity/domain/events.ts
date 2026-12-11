import { Schema } from 'effect'

/** A user registered. */
export class UserRegistered extends Schema.TaggedClass<UserRegistered>()('UserRegistered', {
  userId: Schema.Number,
  username: Schema.String,
  email: Schema.String,
}) {}

/** A user started following another (not published again for a follow that already existed). */
export class UserFollowed extends Schema.TaggedClass<UserFollowed>()('UserFollowed', {
  followerId: Schema.Number,
  followedId: Schema.Number,
}) {}
