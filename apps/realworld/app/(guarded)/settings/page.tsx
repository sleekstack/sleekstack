/** @jsxImportSource @sleekstack/ui */
import { type DraftSpec, useDraft } from '@sleekstack/model'
import { useLoader } from '@sleekstack/router'
import { useAction, useAtomValue, useFormStatus, useSetAtom } from '@sleekstack/ui'
import { Effect, Option, Schema } from 'effect'
import { IdentityApi } from 'virtual:sleek/rpc'
import { type Account, AccountRecord, enterAccount, pushAccount, type UpdateUser } from '../../../modules/identity'
import { Field } from '../../../modules/shared/field'
import { ErrorList, errorsOf, toHome } from '../../../modules/shared/form'
import { myArticles, signedIn } from '../../../modules/shared/loaders'
import { upload } from '../../../modules/shared/upload'
import { MyArticles } from './_my-articles'

const SettingsForm = Schema.Struct({
  image: Schema.String,
  username: Schema.String,
  bio: Schema.String,
  email: Schema.String,
  password: Schema.String,
})
type SettingsForm = typeof SettingsForm.Type

// A blank image or bio is cleared; a blank password leaves the password as it is. Not the record's own Draft: `password`
// is no Account field. Seeded from the Account record, which is empty only once evicted.
const SettingsDraft = {
  schema: () => SettingsForm,
  create: (record) => {
    const user = Option.getOrNull(record)
    return {
      image: user?.image ?? '',
      username: user?.username ?? '',
      bio: user?.bio ?? '',
      email: user?.email ?? '',
      password: '',
    }
  },
  toDto: (d) => Effect.succeed({ ...d, image: d.image.trim() || null, bio: d.bio.trim() ? d.bio : null }),
} satisfies DraftSpec<SettingsForm, UpdateUser, Option.Option<Account>>

const Settings = function* ({ user }: { user: Account }) {
  const mine = yield* Effect.result(useLoader(myArticles))
  yield* enterAccount(user)
  const api = yield* IdentityApi
  const draft = yield* useDraft(SettingsDraft, AccountRecord.atom(user.username))
  const setBio = yield* useSetAtom(draft.field('bio'))
  const setImage = yield* useSetAtom(draft.field('image'))
  // The picture is stored at once; its URL goes into the form, saved with the rest by "Update Settings".
  const [uploaded, uploadImage] = yield* useAction((event) =>
    Effect.flatMap(upload('/uploads', event.formData), (url) => Effect.sync(() => setImage(url))),
  )
  const uploading = (yield* useFormStatus(uploaded)).pending
  // The answer is pushed; a new username is a new id, so the old one is evicted.
  const [saved, save] = yield* useAction(() =>
    Effect.flatMap(draft.toDto(), (dto) =>
      Effect.tap(api.update(dto), (account) =>
        Effect.andThen(
          pushAccount(account),
          account.username === user.username ? Effect.void : AccountRecord.evict(user.username),
        ),
      ),
    ),
  )
  const saving = (yield* useFormStatus(saved)).pending
  const [loggedOut, logout] = yield* useAction(() => api.logout())
  const loggingOut = (yield* useFormStatus(loggedOut)).pending
  const errors = [
    ...errorsOf(yield* useAtomValue(uploaded)),
    ...errorsOf(yield* useAtomValue(saved)),
    ...errorsOf(yield* useAtomValue(loggedOut)),
  ]
  return (
    <div class="settings-page">
      <div class="container page">
        <div class="row">
          <div class="col-md-6 offset-md-3 col-xs-12">
            <h1 class="text-xs-center">Your Settings</h1>
            <ErrorList errors={errors} />
            <form action={uploadImage}>
              <fieldset class="form-group" disabled={uploading}>
                <input
                  class="form-control"
                  type="file"
                  name="image"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                />
                <button class="btn btn-sm btn-outline-secondary" type="submit">
                  Upload picture
                </button>
              </fieldset>
            </form>
            <form action={toHome(saved, save)}>
              <fieldset disabled={saving}>
                <Field value={draft.field('image')} placeholder="URL of profile picture" />
                <Field value={draft.field('username')} placeholder="Your Name" />
                <fieldset class="form-group">
                  <textarea
                    class="form-control form-control-lg"
                    rows={8}
                    placeholder="Short bio about you"
                    value={draft.field('bio')}
                    onInput={(e) => setBio(e.currentTarget.value)}
                  />
                </fieldset>
                <Field value={draft.field('email')} placeholder="Email" type="email" />
                <Field value={draft.field('password')} placeholder="New Password" type="password" />
                <button class="btn btn-lg btn-primary pull-xs-right" type="submit">
                  Update Settings
                </button>
              </fieldset>
            </form>
            <hr />
            <form action={toHome(loggedOut, logout)}>
              <button class="btn btn-outline-danger" type="submit" disabled={loggingOut}>
                Or click here to logout.
              </button>
            </form>
            <hr />
            {mine._tag === 'Success' ? (
              <MyArticles loaded={mine.success.articles} />
            ) : (
              <ErrorList errors={['Your articles could not be loaded: try again']} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

const SignedInSettings = function* () {
  return yield* Effect.match(useLoader(signedIn), {
    onFailure: () => <ErrorList errors={['Your settings could not be loaded: try again']} />,
    onSuccess: (user) => <Settings user={user} />,
  })
}

export default SignedInSettings

export const loaders = [myArticles]
