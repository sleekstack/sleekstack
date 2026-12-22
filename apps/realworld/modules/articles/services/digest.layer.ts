import { handle, schedule } from '@sleekstack/jobs'
import { Layer } from 'effect'
import { SendDigest, SendDigests, sendDigest, sendDigests } from './digest'

/** The weekly digest: queued Mondays at 08:00 UTC, one mail per reader. */
export default Layer.mergeAll(
  schedule('0 8 * * 1', new SendDigests()),
  handle(SendDigests, sendDigests),
  handle(SendDigest, sendDigest),
)
