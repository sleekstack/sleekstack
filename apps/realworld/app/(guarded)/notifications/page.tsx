/** @jsxImportSource @sleekstack/ui */
import { Link, loader, useLoader } from '@sleekstack/router'
import { useAction, useFormStatus } from '@sleekstack/ui'
import { Effect, Schema } from 'effect'
import { table } from 'virtual:sleekstack/routes'
import { NotificationsApi } from 'virtual:sleek/rpc'
import { ErrorList, toPage } from '../../../modules/shared/form'

const Item = Schema.Struct({
  id: Schema.Number,
  kind: Schema.String,
  text: Schema.String,
  url: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  read: Schema.Boolean,
})

/** The viewer's newest notifications. */
const inbox = loader(
  'inbox',
  Schema.Array(Item),
  Effect.flatMap(NotificationsApi, (api) => api.inbox()),
)

const Inbox = function* ({ items }: { items: ReadonlyArray<typeof Item.Type> }) {
  const api = yield* NotificationsApi
  const [result, markRead] = yield* useAction(() => api.markAllRead())
  const { pending } = yield* useFormStatus(result)
  return (
    <div class="container page">
      <div class="row">
        <div class="col-md-8 offset-md-2 col-xs-12">
          <h1>Notifications</h1>
          {items.some((n) => !n.read) && (
            <form action={toPage(result, markRead, () => '/notifications')}>
              <button class="btn btn-sm btn-outline-secondary" type="submit" disabled={pending}>
                Mark all as read
              </button>
            </form>
          )}
          {items.length === 0 ? (
            <p>Nothing yet.</p>
          ) : (
            <ul class="list-group">
              {items.map((n) => (
                <li key={n.id} class={n.read ? 'list-group-item' : 'list-group-item active'}>
                  {n.url ? (
                    <Link table={table} href={n.url as '/'}>
                      {n.text}
                    </Link>
                  ) : (
                    n.text
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

const NotificationsPage = function* () {
  return yield* Effect.match(useLoader(inbox), {
    onFailure: () => <ErrorList errors={['Your notifications could not be loaded: try again']} />,
    onSuccess: (items) => <Inbox items={items} />,
  })
}

export default NotificationsPage

export const loaders = [inbox]
