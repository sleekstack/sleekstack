/** @jsxImportSource @sleekstack/ui */
import { type DraftSpec, useDraft } from '@sleekstack/model'
import { Link } from '@sleekstack/router'
import { type Child, useAction, useAtomValue, useFormStatus } from '@sleekstack/ui'
import { formPost } from '@sleekstack/start/client'
import { Effect } from 'effect'
import { table } from 'virtual:sleekstack/routes'
import { IdentityApi } from 'virtual:sleek/rpc'
import { LoginUser, NewUser, pushAccount } from '../modules/identity'
import { Field } from '../modules/shared/field'
import { ErrorList, errorsOf, postedErrors, toHome } from '../modules/shared/form'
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
  const posted = yield* postedErrors
  return (
    <>
      <ErrorList errors={[...posted, ...errorsOf(outcome)]} />
      <form action={toHome(result, submit)}>
        <input type="hidden" name="_next" value="/" />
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

const RegisterForm = function* () {
  const api = yield* IdentityApi
  const draft = yield* useDraft(RegisterDraft, undefined)
  const [result, submit] = yield* useAction(() =>
    Effect.flatMap(draft.toDto(), (d) => Effect.tap(api.register(d), pushAccount)),
  )
  const { pending } = yield* useFormStatus(result)
  const outcome = yield* useAtomValue(result)
  const posted = yield* postedErrors
  return (
    <>
      <ErrorList errors={[...posted, ...errorsOf(outcome)]} />
      <form action={toHome(result, submit)}>
        <input type="hidden" name="_next" value="/" />
        <Field value={draft.field('username')} name="username" placeholder="Username" />
        <Field value={draft.field('email')} name="email" placeholder="Email" type="email" />
        <Field value={draft.field('password')} name="password" placeholder="Password" type="password" />
        <button
          class="btn btn-lg btn-primary pull-xs-right"
          type="submit"
          disabled={pending}
          {...formPost(IdentityApi, 'register')}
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
