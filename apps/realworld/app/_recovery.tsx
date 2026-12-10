/** @jsxImportSource @sleekstack/ui */
import { type DraftSpec, useDraft } from '@sleekstack/model'
import { Route } from '@sleekstack/router'
import { Result } from '@sleekstack/core'
import { useAction, useAtomValue, useFormStatus } from '@sleekstack/ui'
import { Effect, Schema } from 'effect'
import { IdentityApi } from 'virtual:sleek/rpc'
import { Field } from '../modules/shared/field'
import { ErrorList, errorsOf, toPage } from '../modules/shared/form'
import { AuthPage } from './_auth'

// The link's token is the route's `:token`.
const routeToken = Effect.map(Route, (m) => m.params['token']!)

const EmailInput = Schema.Struct({ email: Schema.String })
const PasswordInput = Schema.Struct({ password: Schema.String })

const EmailDraft = {
  schema: () => EmailInput,
  create: () => ({ email: '' }),
  toDto: (d) => Effect.succeed(d),
} satisfies DraftSpec<typeof EmailInput.Type, typeof EmailInput.Type>

const PasswordDraft = {
  schema: () => PasswordInput,
  create: () => ({ password: '' }),
  toDto: (d) => Effect.succeed(d),
} satisfies DraftSpec<typeof PasswordInput.Type, typeof PasswordInput.Type>

const ForgotForm = function* () {
  const api = yield* IdentityApi
  const draft = yield* useDraft(EmailDraft, undefined)
  const [result, submit] = yield* useAction(() => Effect.flatMap(draft.toDto(), (d) => api.requestPasswordReset(d)))
  const { pending } = yield* useFormStatus(result)
  const outcome = yield* useAtomValue(result)
  if (Result.isSuccess(outcome))
    return <p class="text-xs-center">If an account uses that email, a link to reset its password is on its way.</p>
  return (
    <>
      <ErrorList errors={errorsOf(outcome)} />
      <form action={submit}>
        <Field value={draft.field('email')} placeholder="Email" type="email" />
        <button class="btn btn-lg btn-primary pull-xs-right" type="submit" disabled={pending}>
          Send the link
        </button>
      </form>
    </>
  )
}

const ResetForm = function* () {
  const api = yield* IdentityApi
  const token = yield* routeToken
  const draft = yield* useDraft(PasswordDraft, undefined)
  const [result, submit] = yield* useAction(() =>
    Effect.flatMap(draft.toDto(), (d) => api.resetPassword({ token, password: d.password })),
  )
  const { pending } = yield* useFormStatus(result)
  const outcome = yield* useAtomValue(result)
  return (
    <>
      <ErrorList errors={errorsOf(outcome)} />
      <form action={toPage(result, submit, () => '/login')}>
        <Field value={draft.field('password')} placeholder="New password" type="password" />
        <button class="btn btn-lg btn-primary pull-xs-right" type="submit" disabled={pending}>
          Set the password
        </button>
      </form>
    </>
  )
}

// A button, not a load: a mail scanner that fetches the link must not spend it.
const VerifyForm = function* () {
  const api = yield* IdentityApi
  const token = yield* routeToken
  const [result, submit] = yield* useAction(() => api.verifyEmail({ token }))
  const { pending } = yield* useFormStatus(result)
  const outcome = yield* useAtomValue(result)
  if (Result.isSuccess(outcome)) return <p class="text-xs-center">Your email is confirmed.</p>
  return (
    <>
      <ErrorList errors={errorsOf(outcome)} />
      <form action={submit}>
        <button class="btn btn-lg btn-primary pull-xs-right" type="submit" disabled={pending}>
          Confirm my email
        </button>
      </form>
    </>
  )
}

export const ForgotPasswordPage = () => (
  <AuthPage title="Forgot your password?" other="We will mail you a link to choose a new one.">
    <ForgotForm />
  </AuthPage>
)

export const ResetPasswordPage = () => (
  <AuthPage title="Choose a new password" other="The link works once, within an hour of the mail.">
    <ResetForm />
  </AuthPage>
)

export const VerifyEmailPage = () => (
  <AuthPage title="Confirm your email" other="One click and your account is confirmed.">
    <VerifyForm />
  </AuthPage>
)
