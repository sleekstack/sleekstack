import { send } from '@sleekstack/mail'
import { Schema } from 'effect'
import { conduitConfig } from '../../shared/services/config'
import { UserRepository } from './user-repository'

/** Sends user `userId` the welcome mail: queued on registration, so a slow or failing mail server never fails it. */
export class SendWelcome extends Schema.TaggedClass<SendWelcome>()('SendWelcome', { userId: Schema.Number }) {}

const Welcome = (props: { readonly username: string; readonly url: string }) => (
  <div>
    <h1>Welcome to Conduit, {props.username}</h1>
    <p>
      Your account is ready. <a href={`${props.url}/editor`}>Write your first article</a>, or{' '}
      <a href={props.url}>read what others wrote</a>.
    </p>
  </div>
)

/** Mails the welcome to the user, if they still exist. */
export function* sendWelcome(job: SendWelcome) {
  const user = yield* (yield* UserRepository).contact(job.userId)
  if (!user) return
  const url = yield* conduitConfig.url
  yield* send({ to: user.email, subject: 'Welcome to Conduit', body: <Welcome username={user.username} url={url} /> })
}
