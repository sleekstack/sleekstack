import { hashPassword, signOneTime, verifyOneTime } from '@sleekstack/auth'
import { dispatch } from '@sleekstack/jobs'
import { send } from '@sleekstack/mail'
import { Clock, Effect, Option, Schema } from 'effect'
import { requiredText, validateFields, ValidationError } from '../../../errors'
import { conduitConfig } from '../../shared/services/config'
import { Service } from '@sleekstack/start'
import { throttle } from './identity'
import { UserRepository } from './user-repository'

const validatePassword = validateFields(Schema.Struct({ password: requiredText }))
const RESET = 'reset-password'
const VERIFY = 'verify-email'

/** Mails user `userId` a link to reset their password. */
export class SendPasswordReset extends Schema.TaggedClass<SendPasswordReset>()('SendPasswordReset', {
  userId: Schema.Number,
}) {}

/** Mails user `userId` a link that confirms their email. */
export class SendVerification extends Schema.TaggedClass<SendVerification>()('SendVerification', {
  userId: Schema.Number,
}) {}

interface EmailState {
  readonly email: string
  readonly emailVerifiedAt: string | null
}

const verifyState = (row: EmailState) => `${row.email}|${row.emailVerifiedAt ?? ''}`

const invalidLink = () => new ValidationError({ errors: { link: ['is invalid or has expired'] } })

const LinkMail = (props: { readonly text: string; readonly url: string }) => (
  <div>
    <p>{props.text}</p>
    <p>
      <a href={props.url}>{props.url}</a>
    </p>
    <p>If you did not ask for this, ignore this mail.</p>
  </div>
)

/** Mails the reset link, valid for an hour and spent by the reset. */
export function* sendPasswordReset(job: SendPasswordReset) {
  const users = yield* UserRepository
  const row = yield* users.passwordReset(job.userId).pipe(Effect.orDie)
  if (!row) return
  const token = yield* signOneTime(job.userId, { purpose: RESET, state: row.passwordHash, ttl: '1 hour' })
  const url = `${yield* conduitConfig.url}/reset-password/${token}`
  yield* send({
    to: row.email,
    subject: 'Reset your Conduit password',
    body: <LinkMail text={`Hi ${row.username}, follow this link within an hour to choose a new password:`} url={url} />,
  })
}

/** Mails the confirm link, valid for three days and spent by the confirmation or an email change. */
export function* sendVerification(job: SendVerification) {
  const users = yield* UserRepository
  const row = yield* users.emailVerification(job.userId).pipe(Effect.orDie)
  if (!row || row.emailVerifiedAt) return
  const token = yield* signOneTime(job.userId, { purpose: VERIFY, state: verifyState(row), ttl: '3 days' })
  const url = `${yield* conduitConfig.url}/verify-email/${token}`
  yield* send({
    to: row.email,
    subject: 'Confirm your Conduit email',
    body: <LinkMail text={`Hi ${row.username}, follow this link to confirm this is your email:`} url={url} />,
  })
}

/**
 * Password resets and email confirmations by one-time link: what the identity RPC File calls; the mails are Jobs.
 * `Recovery.Default` is the Layer.
 */
export class Recovery extends Service<Recovery>()('realworld/server/Recovery', { users: UserRepository }) {
  /**
   * Queues a reset link for the account that uses `email`. It answers the same whether one does or not, so it tells
   * no one which emails have accounts; it is rate limited like login.
   */
  *requestPasswordReset(email: string) {
    yield* throttle('reset', email)
    const row = yield* this.users.byField('email', email.trim()).pipe(Effect.orDie)
    if (row) yield* dispatch(new SendPasswordReset({ userId: row.id }), { unique: true })
  }

  /** Sets the password of the user a reset link names; the link is spent. */
  *resetPassword(input: { readonly token: string; readonly password: string }) {
    const { password } = yield* validatePassword(input)
    const users = this.users
    let verifiedHash: string | undefined
    const id = yield* verifyOneTime(input.token, {
      purpose: RESET,
      state: (sub) =>
        Effect.map(Effect.orDie(users.passwordReset(sub)), (row) => {
          verifiedHash = row?.passwordHash
          return Option.fromNullishOr(verifiedHash)
        }),
    }).pipe(Effect.catchTag('InvalidToken', () => Effect.fail(invalidLink())))
    if (verifiedHash === undefined) return yield* invalidLink()
    const hash = yield* hashPassword(password)
    const updated = yield* users.resetPassword(id, verifiedHash, hash).pipe(Effect.orDie)
    if (!updated) return yield* invalidLink()
  }

  /** Marks the email of the user a confirm link names as confirmed; the link is spent. */
  *verifyEmail(input: { readonly token: string }) {
    const users = this.users
    let verified: EmailState | undefined
    const id = yield* verifyOneTime(input.token, {
      purpose: VERIFY,
      state: (sub) =>
        Effect.map(Effect.orDie(users.emailVerification(sub)), (row) => {
          verified = row
          return Option.map(Option.fromNullishOr(row), verifyState)
        }),
    }).pipe(Effect.catchTag('InvalidToken', () => Effect.fail(invalidLink())))
    if (!verified) return yield* invalidLink()
    const at = new Date(yield* Clock.currentTimeMillis).toISOString()
    const updated = yield* users.confirmEmail(id, verified, at).pipe(Effect.orDie)
    if (!updated) return yield* invalidLink()
  }
}
