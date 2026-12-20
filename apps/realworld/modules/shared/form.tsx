import { type Atom, Result } from '@sleekstack/core'
import { redirect, Route } from '@sleekstack/router'
import { formFeedback, type FormFeedback, NetworkError, UploadRefusal } from '@sleekstack/start/client'
import { type ActionEvent, type BoundAction, type FormAction, Store } from '@sleekstack/ui'
import { Cause, Effect, Option } from 'effect'
import { ValidationError } from '../../errors'
import { IdentityApi } from 'virtual:sleek/rpc'

type FailureKey =
  | 'session'
  | 'limit'
  | 'invalid'
  | 'retry'
  | 'title'
  | 'titleTooLong'
  | 'description'
  | 'body'
  | 'comment'
  | 'email'
  | 'username'
  | 'takenEmail'
  | 'takenUsername'
  | 'image'
  | 'password'
  | 'cover'
  | 'pictureSize'
  | 'formSize'
  | 'pictureType'
  | 'pictureDuplicate'
  | 'pictureEmpty'
  | 'pictureMissing'
  | 'pictureMalformed'
  | 'uploadWait'
  | 'uploadLimit'
export type FailureText = (key: `error.${FailureKey}`, values?: { count: number | string }) => string

const messagesOf = (error: unknown, text?: FailureText): ReadonlyArray<string> => {
  const e = error as
    | { _tag?: string; errors?: Readonly<Record<string, ReadonlyArray<string>>>; reasons?: Record<string, string> }
    | undefined
  if (text) {
    if (e?._tag === 'Unauthorized') return [text('error.session')]
    if (e?._tag === 'TooManyRequests') return [text('error.limit')]
    if (e?._tag === 'ValidationError' || e?._tag === 'Forbidden') {
      const fields = Object.keys(e.errors ?? {})
      if (fields.length)
        return fields.map((field) => {
          if (field === 'username' || field === 'email') {
            if (e.reasons?.[field] === 'taken')
              return text(field === 'email' ? 'error.takenEmail' : 'error.takenUsername')
            return text(`error.${field}`)
          }
          if (
            field === 'title' ||
            field === 'description' ||
            field === 'body' ||
            field === 'image' ||
            field === 'cover' ||
            field === 'password'
          )
            return text(`error.${field}`)
          return text('error.invalid')
        })
      return [text('error.invalid')]
    }
    return [text(e?._tag === 'DecodeError' || e?._tag === 'SchemaError' ? 'error.invalid' : 'error.retry')]
  }
  if ((e?._tag === 'ValidationError' || e?._tag === 'Forbidden') && e.errors)
    return Object.entries(e.errors).flatMap(([field, messages]) => messages.map((m) => `${field} ${m}`))
  if (e?._tag === 'Unauthorized') return ['Your session has ended: sign in again']
  if (e?._tag === 'TooManyRequests') return ['Too many attempts: wait a minute and try again']
  if (e?._tag === 'Forbidden' || e?._tag === 'ValidationError' || e?._tag === 'DecodeError')
    return ['Check what you entered and try again']
  return ['Something went wrong: try again']
}

/** What a `useAction` result shows under its form: nothing, or the messages of its failure. */
export const errorsOf = (outcome: Result.Result<unknown, unknown>, text?: FailureText): ReadonlyArray<string> =>
  Result.isFailure(outcome) ? messagesOf(Option.getOrUndefined(Cause.findErrorOption(outcome.cause)), text) : []

export const editorErrors = (
  outcome: Result.Result<unknown, unknown>,
  feedback: FormFeedback | undefined,
  { t, failure, hasAttempt }: { t: FailureText; failure: FailureText | undefined; hasAttempt: boolean },
) => {
  const error = Result.isFailure(outcome) ? Option.getOrUndefined(Cause.findErrorOption(outcome.cause)) : undefined
  if (error instanceof ValidationError) {
    const { title, ...errors } = error.errors
    return {
      title: title && t(error.reasons?.title === 'invalid' ? 'error.titleTooLong' : 'error.title'),
      messages: Object.keys(errors).length
        ? messagesOf({ _tag: error._tag, reasons: error.reasons, errors }, failure)
        : [],
    }
  }
  if (Result.isInitial(outcome)) {
    if (feedback) {
      const title = feedback.issues.find(({ path }) => path.length === 1 && path[0] === 'title')
      return {
        title: title && t(title.reason === 'invalid' ? 'error.titleTooLong' : 'error.title'),
        messages: feedback.reason
          ? messagesOf({ _tag: feedback.reason }, t)
          : feedback.issues.flatMap(({ path: [field] }) =>
              field === 'title'
                ? []
                : [t(field === 'description' || field === 'body' ? `error.${field}` : 'error.invalid')],
            ),
      }
    }
    if (hasAttempt && typeof document !== 'undefined') {
      return {
        title: document.getElementById('title-error')?.textContent ?? undefined,
        messages: Array.from(document.querySelectorAll('#editor-errors li'), (item) => item.textContent ?? ''),
      }
    }
  }
  return { messages: errorsOf(outcome, failure) }
}

const pictureErrors = {
  'file-limit': 'error.pictureSize',
  'body-limit': 'error.formSize',
  'wrong-type': 'error.pictureType',
  duplicate: 'error.pictureDuplicate',
  empty: 'error.pictureEmpty',
  missing: 'error.pictureMissing',
  malformed: 'error.pictureMalformed',
  blank: 'error.image',
  invalid: 'error.image',
  taken: 'error.image',
} as const

export const settingsErrors = (
  outcome: Result.Result<unknown, unknown>,
  feedback: FormFeedback | undefined,
  { t, failure: text }: { t: FailureText; failure: FailureText | undefined },
) => {
  const error = Result.isFailure(outcome) ? Option.getOrUndefined(Cause.findErrorOption(outcome.cause)) : undefined
  const posted = Result.isInitial(outcome) ? feedback : undefined
  const reason =
    error instanceof UploadRefusal ? error.reason : posted?.issues.find((issue) => issue.path[0] === 'image')?.reason
  if (reason) return { image: t(pictureErrors[reason]), messages: [] }
  const retry = error instanceof NetworkError ? error.retryAfter : posted?.retryAfter
  if (retry !== undefined) return { messages: [t('error.uploadWait', { count: text ? retry : String(retry) })] }
  if ((error instanceof NetworkError && error.status === 429) || posted?.reason === 'TooManyRequests')
    return { messages: [t('error.uploadLimit')] }
  if (
    (error instanceof NetworkError && (error.status === 401 || error.status === 403)) ||
    posted?.reason === 'Forbidden'
  )
    return { messages: [t('error.session')] }
  if (posted) return { messages: messagesOf({ _tag: posted.reason ?? 'DecodeError' }, text) }
  if (Result.isInitial(outcome) && typeof document !== 'undefined') {
    const image = document.getElementById('image-error')?.textContent
    if (image) return { image, messages: [] }
    const messages = Array.from(document.querySelectorAll('#settings-errors li'), (item) => item.textContent ?? '')
    if (messages.length) return { messages }
  }
  return { messages: errorsOf(outcome, text) }
}

/**
 * The form `action` for a `useAction` pair: runs it and, once `result` is a success, navigates to `to(value)`, where the
 * next page's loaders run again. After a failure it stays, and the Draft keeps its edits.
 */
export const toPage =
  <A,>(result: Atom.Atom<Result.Result<A, unknown>>, run: BoundAction<any>, to: (value: A) => string): FormAction =>
  (event: ActionEvent) =>
    Effect.andThen(
      run(event),
      Effect.flatMap(Store, (store) => {
        const outcome = store.get(result)
        return Result.isSuccess(outcome) ? redirect(to(outcome.value)) : Effect.void
      }),
    )

/** `toPage` to `/`, where the next page's loaders read the viewer again. */
export const toHome = (result: Atom.Atom<Result.Result<unknown, unknown>>, run: BoundAction<any>): FormAction =>
  toPage(result, run, () => '/')

/**
 * The messages of a form posted without JavaScript that failed: the server sends the page back with `?error=<tag>`.
 * Only the tag travels, so the page shows its own words for it, never text from the URL.
 */
export const postedErrors = (text?: FailureText) =>
  Effect.map(Route, (m) => {
    const tag = new URLSearchParams(m.search).get('error')
    return tag ? messagesOf({ _tag: tag }, text) : []
  })

/** Adopt the server's messages for the first render only, without transferring them as Loader data. */
export const registrationErrors = Effect.map(formFeedback(IdentityApi, 'register'), (feedback) => {
  const initial: Record<string, string> = {}
  if (feedback) {
    for (const { path, reason } of feedback.issues) {
      const field = path[0]!
      const label = field[0]!.toUpperCase() + field.slice(1)
      initial[field] =
        reason === 'taken'
          ? `${label} is taken`
          : reason === 'blank' || reason === 'missing'
            ? `Enter your ${field}`
            : `Check your ${field}`
    }
    if (feedback.reason) initial.register = messagesOf({ _tag: feedback.reason })[0]!
  } else if (typeof document !== 'undefined') {
    for (const field of ['register', 'username', 'email', 'password']) {
      const text = document.getElementById(`${field}-error`)?.textContent
      if (text) initial[field] = text
    }
  }
  return initial
})

export const ErrorList = ({ errors }: { errors: ReadonlyArray<string> }) =>
  errors.length > 0 ? (
    <ul class="error-messages">
      {errors.map((m, i) => (
        <li key={i}>{m}</li>
      ))}
    </ul>
  ) : (
    <></>
  )
