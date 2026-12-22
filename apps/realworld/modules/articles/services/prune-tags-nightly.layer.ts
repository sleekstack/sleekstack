import { schedule } from '@sleekstack/jobs'
import { PruneTags } from './prune-tags'

/** Queues `PruneTags` at 03:00 UTC every night, once however many server processes run. */
export default schedule('0 3 * * *', new PruneTags())
