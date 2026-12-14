/** @jsxImportSource @sleekstack/ui */
import { Result } from '@sleekstack/core'
import { type DraftSpec, useDraft } from '@sleekstack/model'
import { useTask } from './_messages'
import { Base, Link } from '@sleekstack/router'
import { type Child, useAction, useAtomValue, useEffect, useFormStatus, useLocal } from '@sleekstack/ui'
import { formFeedback, formPost, type FormIssue } from '@sleekstack/start/client'
import { Cause, Effect, Option } from 'effect'
import { table } from 'virtual:sleekstack/routes'
import { IdentityApi } from 'virtual:sleek/rpc'
import { LoginUser, NewUser, pushAccount } from '../modules/identity'
import { Field } from '../modules/shared/field'
import { ErrorList, errorsOf, postedErrors, registrationErrors, toHome } from '../modules/shared/form'
import { authLoaders } from '../modules/shared/loaders'
import { code } from './_links'

export const AuthPage = ({ title, other, children }: { title: string; other: Child; children?: Child }) => (
  <div class="auth-page">
    <div class="container page">
      <div class="row">
        <div class="col-md-6 offset-md-3 col-xs-12">
          <h1 class="text-xs-center">{title}</h1>
          <p class="text-xs-center">{other}</p>
          {children}
        </div>
      </div>
    </div>
  </div>
)

// The server validates: the Drafts hold what the inputs hold and are sent as they are.
const LoginDraft = {
  schema: () => LoginUser,
  create: () => ({ email: '', password: '' }),
  toDto: (d) => Effect.succeed(d),
} satisfies DraftSpec<LoginUser, LoginUser>

const RegisterDraft = {
  schema: () => NewUser,
  create: () => ({ username: '', email: '', password: '' }),
  toDto: (d) => Effect.succeed(d),
} satisfies DraftSpec<NewUser, NewUser>

const LoginForm = function* () {
  const api = yield* IdentityApi
  const draft = yield* useDraft(LoginDraft, undefined)
  const [result, submit] = yield* useAction(() =>
    Effect.flatMap(draft.toDto(), (d) => Effect.tap(api.login(d), pushAccount)),
  )
  const { pending } = yield* useFormStatus(result)
  const outcome = yield* useAtomValue(result)
  const { failure } = yield* useTask
  const base = yield* Base
  const posted = yield* postedErrors(failure)
  return (
    <>
      <ErrorList errors={[...posted, ...errorsOf(outcome, failure)]} />
      <form action={toHome(result, submit)}>
        <input type="hidden" name="_next" value={base || '/'} />
        <Field value={draft.field('email')} name="email" placeholder="Email" type="email" />
        <Field value={draft.field('password')} name="password" placeholder="Password" type="password" />
        <button
          class="btn btn-lg btn-primary pull-xs-right"
          type="submit"
          disabled={pending}
          {...formPost(IdentityApi, 'login')}
        >
          Sign in
        </button>
      </form>
    </>
  )
}

const required = {
  username: 'register.requiredUsername',
  email: 'register.requiredEmail',
  password: 'register.requiredPassword',
} as const

const registrationMessage = (field: string, reason?: FormIssue['reason']) => {
  if (field !== 'username' && field !== 'email' && field !== 'password') return 'error.invalid'
  if (reason === 'blank' || reason === 'missing') return required[field]
  if (reason === 'taken' && field !== 'password') return field === 'email' ? 'error.takenEmail' : 'error.takenUsername'
  return `error.${field}` as const
}

const RegisterForm = function* () {
  const { t, failure } = yield* useTask
  const base = yield* Base
  const api = yield* IdentityApi
  const draft = yield* useDraft(RegisterDraft, undefined)
  const [result, submit] = yield* useAction(() =>
    Effect.flatMap(draft.toDto(), (d) => Effect.tap(api.register(d), pushAccount)),
  )
  const { pending } = yield* useFormStatus(result)
  const outcome = yield* useAtomValue(result)
  const error = Result.isFailure(outcome) ? Option.getOrUndefined(Cause.findErrorOption(outcome.cause)) : undefined
  const errors =
    failure && error?._tag === 'ValidationError'
      ? Object.keys(error.errors).map((field) => t(registrationMessage(field, error.reasons?.[field])))
      : errorsOf(outcome, failure)

  const feedback = failure ? yield* formFeedback('IdentityApi.register') : undefined
  const initial: Record<string, string> = feedback ? {} : yield* registrationErrors
  if (feedback) {
    for (const { path, reason } of feedback.issues) {
      const field = path[0]
      if (field) initial[field] = t(registrationMessage(field, reason))
    }
    if (feedback.reason) {
      const keys = {
        TooManyRequests: 'error.limit',
        Unauthorized: 'error.session',
        Forbidden: 'error.invalid',
        Failure: 'error.retry',
      } as const
      initial.register = t(keys[feedback.reason])
    }
  }
  const [posted, setPosted] = yield* useLocal(initial)
  yield* useEffect(() => {
    if (Object.keys(posted).length) setPosted({})
  }, [])
  return (
    <>
      {posted.register && (
        <p id="register-error" class="error-messages">
          {posted.register}
        </p>
      )}
      <ErrorList errors={errors} />
      <form action={toHome(result, submit)}>
        <input type="hidden" name="_next" value={base || '/'} />
        <Field value={draft.field('username')} name="username" placeholder="Username" error={posted.username} />
        <Field value={draft.field('email')} name="email" placeholder="Email" type="email" error={posted.email} />
        <Field
          value={draft.field('password')}
          name="password"
          placeholder="Password"
          type="password"
          error={posted.password}
        />
        <button
          class="btn btn-lg btn-primary pull-xs-right"
          type="submit"
          disabled={pending}
          {...formPost(IdentityApi, 'register', base)}
        >
          Sign up
        </button>
      </form>
    </>
  )
}

export const LoginPage = () => (
  <AuthPage
    title="Sign in"
    other={
      <Link table={table} loaders={authLoaders} code={code('/register')} href="/register">
        Need an account?
      </Link>
    }
  >
    <LoginForm />
    <p class="text-xs-center">
      <Link table={table} loaders={authLoaders} code={code('/forgot-password')} href="/forgot-password">
        Forgot your password?
      </Link>
    </p>
  </AuthPage>
)

export const RegisterPage = () => (
  <AuthPage
    title="Sign up"
    other={
      <Link table={table} loaders={authLoaders} code={code('/login')} href="/login">
        Have an account?
      </Link>
    }
  >
    <RegisterForm />
  </AuthPage>
)
