import { Repository } from '@sleekstack/model/server'
import { FollowModel, models, type Tables } from '../../shared/models'

/** The follows' Repository: the default `get` and `delete` find and remove one follow. */
export class FollowRepository extends Repository<FollowRepository, Tables>()(FollowModel, undefined, { models }) {
  /** Adds the follow; whether it is new, since following twice is a no-op. */
  *follow(followerId: number, followedId: number) {
    const inserted = yield* this.run(
      this.insertInto()
        .values({ followerId, followedId })
        .onConflict((conflict) => conflict.doNothing())
        .returning('followerId'),
    )
    return inserted.length > 0
  }

  /** Readers who follow someone and have the weekly digest enabled. */
  digestReaders() {
    return this.run(
      this.selectFrom()
        .innerJoin('users', 'users.id', 'follows.followerId')
        .select('follows.followerId as id')
        .where('users.weeklyDigest', '=', true)
        .distinct(),
    )
  }
}
