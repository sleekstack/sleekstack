import { type DraftSpec, useDraft } from '@sleekstack/record'
import { Base, useLoader } from '@sleekstack/router'
import { formFeedback, formPost, multipartPost } from '@sleekstack/start/client'
import { useAction, useAtomValue, useFormStatus, useSetAtom } from '@sleekstack/ui'
import { Effect, Option, Schema } from 'effect'
import { IdentityApi } from 'virtual:sleek/rpc'
import { type Account, AccountRecord, enterAccount, pushAccount } from '../../../modules/identity'
import { Field } from '../../../modules/shared/field'
import { ErrorList, errorsOf, settingsErrors, toHome } from '../../../modules/shared/form'
import { myArticles, signedIn, weeklyDigest } from '../../../modules/shared/loaders'

import { useTask } from '../../_messages'
import { MyArticles } from './_my-articles'

const SettingsForm = Schema.Struct({
  imageUrl: Schema.String,
  username: AccountRecord.draftSchema.fields.username,
  bio: Schema.String,
  email: AccountRecord.draftSchema.fields.email,
  password: Schema.String,
})
type SettingsForm = typeof SettingsForm.Type

// The browser owns the file selection. Only text fields come from the Account record.
const SettingsDraft = {
  schema: () => SettingsForm,
  create: (record) => {
    const user = Option.getOrNull(record)
    return {
      imageUrl: user?.image ?? '',
      username: user?.username ?? '',
      bio: user?.bio ?? '',
      email: user?.email ?? '',
      password: '',
    }
  },
  toDto: (fields) => Effect.succeed(fields),
} satisfies DraftSpec<SettingsForm, SettingsForm, Option.Option<Account>>

const Settings = function* ({ user, digestEnabled }: { user: Account; digestEnabled: boolean }) {
  const base = yield* Base
  const { t, failure } = yield* useTask
  const mine = yield* Effect.result(useLoader(myArticles))
  yield* enterAccount(user)
  const api = yield* IdentityApi
  const draft = yield* useDraft(SettingsDraft, AccountRecord.atom(user.username))
  const setBio = yield* useSetAtom(draft.field('bio'))
  const [saved, save] = yield* useAction((event) =>
    Effect.tap(multipartPost(IdentityApi, 'settings', event.formData), (account) =>
      Effect.andThen(
        pushAccount(account),
        account.username === user.username ? Effect.void : AccountRecord.evict(user.username),
      ),
    ),
  )
  const saving = (yield* useFormStatus(saved)).pending
  const [loggedOut, logout] = yield* useAction(() => api.logout())
  const loggingOut = (yield* useFormStatus(loggedOut)).pending
  const feedback = yield* formFeedback(IdentityApi, 'settings')
  const { image, messages } = settingsErrors(yield* useAtomValue(saved), feedback, { t, failure })
  const errors = [...messages, ...errorsOf(yield* useAtomValue(loggedOut), failure)]
  return (
    <div class="settings-page">
      <div class="container page">
        <div class="row">
          <div class="col-md-6 offset-md-3 col-xs-12">
            <h1 class="text-xs-center">{t('settings.heading')}</h1>
            <div id="settings-errors" role="alert">
              <ErrorList errors={errors} />
            </div>
            <form action={toHome(saved, save)}>
              <input type="hidden" name="_next" value={base || '/'} />
              <fieldset disabled={saving} style="min-width:0">
                <fieldset class="form-group" style="min-width:0">
                  <label for="settings-picture">{t('settings.picture')}</label>
                  <input
                    class="form-control"
                    type="file"
                    id="settings-picture"
                    style="max-width:100%"
                    aria-invalid={image ? 'true' : undefined}
                    aria-describedby={image ? 'image-error' : undefined}
                    name="image"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                  />
                  {image && (
                    <p class="error-messages" id="image-error" role="alert">
                      {image}
                    </p>
                  )}
                </fieldset>
                <Field name="imageUrl" value={draft.field('imageUrl')} placeholder={t('settings.image')} />
                <Field name="username" value={draft.field('username')} placeholder={t('settings.username')} />
                <fieldset class="form-group">
                  <textarea
                    class="form-control form-control-lg"
                    rows={8}
                    name="bio"
                    placeholder={t('settings.bio')}
                    aria-label={t('settings.bio')}
                    value={draft.field('bio')}
                    onInput={(e) => setBio(e.currentTarget.value)}
                  />
                </fieldset>
                <Field name="email" value={draft.field('email')} placeholder={t('settings.email')} type="email" />
                <Field
                  name="password"
                  value={draft.field('password')}
                  placeholder={t('settings.password')}
                  type="password"
                />
                <fieldset class="form-group">
                  <input type="hidden" name="weeklyDigestPresent" value="1" />
                  <label>
                    <input type="checkbox" name="weeklyDigest" value="on" checked={digestEnabled} />{' '}
                    {t('settings.weeklyDigest')}
                  </label>
                </fieldset>
                <button
                  class="btn btn-lg btn-primary pull-xs-right"
                  type="submit"
                  formenctype="multipart/form-data"
                  {...formPost(IdentityApi, 'settings', base)}
                >
                  {t('settings.save')}
                </button>
              </fieldset>
            </form>
            <hr />
            <form action={toHome(loggedOut, logout)}>
              <button class="btn btn-outline-danger" type="submit" disabled={loggingOut}>
                {t('settings.logout')}
              </button>
            </form>
            <hr />
            {mine._tag === 'Success' ? (
              <MyArticles loaded={mine.success.articles} />
            ) : (
              <ErrorList errors={[t('settings.articlesFailed')]} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

const SignedInSettings = function* () {
  const { t } = yield* useTask
  return yield* Effect.match(Effect.zip(useLoader(signedIn), useLoader(weeklyDigest)), {
    onFailure: () => <ErrorList errors={[t('settings.failed')]} />,
    onSuccess: ([user, digestEnabled]) => <Settings user={user} digestEnabled={digestEnabled} />,
  })
}

export default SignedInSettings

export const loaders = [myArticles, weeklyDigest]
