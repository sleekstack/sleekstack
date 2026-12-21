import { Repository } from '@sleekstack/model/server'
import { FollowModel, models, type Tables } from '../../shared/models'

/** The follows' Repository: `create` with `onConflict: 'ignore'` adds a follow once, `get` and `delete` find and remove one. */
export class FollowRepository extends Repository<FollowRepository, Tables>()(FollowModel, undefined, { models }) {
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
