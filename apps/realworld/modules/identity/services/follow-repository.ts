import { Repository } from '@sleekstack/model/server'
import { FollowModel, type Tables } from '../../shared/models'

/** The follows' Repository: the default `get` and `delete` find and remove one follow. */
export class FollowRepository extends Repository<FollowRepository, Tables>()(FollowModel) {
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

  /** Everyone who follows someone: who a digest goes to. */
  digestReaders() {
    return this.run(this.selectFrom().select('followerId as id').distinct())
  }
}
