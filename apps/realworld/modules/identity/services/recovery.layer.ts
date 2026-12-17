import { listen } from '@sleekstack/events'
import { dispatch, handle } from '@sleekstack/jobs'
import { Layer } from 'effect'
import { UserRegistered } from '..'
import { Recovery, SendPasswordReset, SendVerification, sendPasswordReset, sendVerification } from './recovery'

/** `Recovery`, and the reset and confirm mails, sent by the worker; a registration queues the confirm mail. */
export default Layer.mergeAll(
  Recovery.Default,
  listen(UserRegistered, (e) => dispatch(new SendVerification({ userId: e.userId }))),
  handle(SendPasswordReset, sendPasswordReset),
  handle(SendVerification, sendVerification),
)
