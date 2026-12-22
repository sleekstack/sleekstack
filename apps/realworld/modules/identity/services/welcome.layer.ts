import { listen } from '@sleekstack/events'
import { dispatch, handle } from '@sleekstack/jobs'
import { Layer } from 'effect'
import { UserRegistered } from '..'
import { SendWelcome, sendWelcome } from './welcome'

/** A registration queues the welcome mail; the worker sends it. */
export default Layer.mergeAll(
  listen(UserRegistered, (e) => dispatch(new SendWelcome({ userId: e.userId }))),
  handle(SendWelcome, sendWelcome),
)
