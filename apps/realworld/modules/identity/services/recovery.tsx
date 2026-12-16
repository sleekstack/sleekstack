/** @jsxImportSource @sleekstack/ui */
import { hashPassword, signOneTime, verifyOneTime } from '@sleekstack/auth'
import { dispatch } from '@sleekstack/jobs'
import { send } from '@sleekstack/mail'
import { Clock, Effect, Option, Schema } from 'effect'
import { requiredText, validateFields, ValidationError } from '../../../errors'
import { conduitConfig } from '../../shared/services/config'
import { Db } from '../../shared/services/db'
import { byField, throttle } from './identity'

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

interface Row {
  readonly email: string
  readonly username: string
  readonly password_hash: string
  readonly email_verified_at: string | null
}

const userRow = (id: number | string) =>
  Effect.flatMap(Db, (sql) => sql<Row>`SELECT * FROM users WHERE id = ${id}`).pipe(
    Effect.map((rows) => Option.fromNullishOr(rows[0])),
    Effect.orDie,
  )

// What spends each link: a reset link the new password hash, a confirm link the email and its confirmation.
const resetState = (row: Row) => row.password_hash
const verifyState = (row: Row) => `${row.email}|${row.email_verified_at ?? ''}`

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

/**
 * Queues a reset link for the account that uses `email`. It answers the same whether one does or not, so it tells
 * no one which emails have accounts; it is rate limited like login.
 */
export const requestPasswordReset = (email: string) =>
  Effect.gen(function* () {
    yield* throttle('reset', email)
    const row = yield* byField('email', email.trim())
    if (row) yield* dispatch(new SendPasswordReset({ userId: row.id }), { unique: true })
  })

/** Mails the reset link, valid for an hour and spent by the reset. */
export const sendPasswordReset = (job: SendPasswordReset) =>
  Effect.gen(function* () {
    const row = yield* userRow(job.userId)
    if (Option.isNone(row)) return
    const token = yield* signOneTime(job.userId, { purpose: RESET, state: resetState(row.value), ttl: '1 hour' })
    const url = `${yield* conduitConfig.url}/reset-password/${token}`
    yield* send({
      to: row.value.email,
      subject: 'Reset your Conduit password',
      body: (
        <LinkMail
          text={`Hi ${row.value.username}, follow this link within an hour to choose a new password:`}
          url={url}
        />
      ),
    })
  })

/** Sets the password of the user a reset link names; the link is spent. */
export const resetPassword = (input: { readonly token: string; readonly password: string }) =>
  Effect.gen(function* () {
    const { password } = yield* validatePassword(input)
    let verifiedHash: string | undefined
    const id = yield* verifyOneTime(input.token, {
      purpose: RESET,
      state: (sub) =>
        Effect.map(userRow(sub), (row) => {
          const state = Option.map(row, resetState)
          verifiedHash = Option.getOrUndefined(state)
          return state
        }),
    }).pipe(Effect.catchTag('InvalidToken', () => Effect.fail(invalidLink())))
    if (verifiedHash === undefined) return yield* invalidLink()
    const hash = yield* hashPassword(password)
    const sql = yield* Db
    const updated = yield* sql`
      UPDATE users SET password_hash = ${hash}, session_epoch = session_epoch + 1
      WHERE id = ${id} AND password_hash = ${verifiedHash}
      RETURNING id`.pipe(Effect.orDie)
    if (updated.length === 0) return yield* invalidLink()
  })

/** Mails the confirm link, valid for three days and spent by the confirmation or an email change. */
export const sendVerification = (job: SendVerification) =>
  Effect.gen(function* () {
    const row = yield* userRow(job.userId)
    if (Option.isNone(row) || row.value.email_verified_at) return
    const token = yield* signOneTime(job.userId, { purpose: VERIFY, state: verifyState(row.value), ttl: '3 days' })
    const url = `${yield* conduitConfig.url}/verify-email/${token}`
    yield* send({
      to: row.value.email,
      subject: 'Confirm your Conduit email',
      body: <LinkMail text={`Hi ${row.value.username}, follow this link to confirm this is your email:`} url={url} />,
    })
  })

/** Marks the email of the user a confirm link names as confirmed; the link is spent. */
export const verifyEmail = (input: { readonly token: string }) =>
  Effect.gen(function* () {
    const id = yield* verifyOneTime(input.token, {
      purpose: VERIFY,
      state: (sub) => Effect.map(userRow(sub), Option.map(verifyState)),
    }).pipe(Effect.catchTag('InvalidToken', () => Effect.fail(invalidLink())))
    const at = new Date(yield* Clock.currentTimeMillis).toISOString()
    yield* Effect.flatMap(Db, (sql) => sql`UPDATE users SET email_verified_at = ${at} WHERE id = ${id}`).pipe(
      Effect.orDie,
    )
  })
