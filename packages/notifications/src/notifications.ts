import { Db, idColumn } from '@sleekstack/db'
import { type Mail, Mailer } from '@sleekstack/mail'
import { Realtime } from '@sleekstack/realtime'
import { Clock, Context, Effect, Layer } from 'effect'

/** What a notification says: its kind (`followed`), one line of text, and where it leads. */
export interface Notice {
  readonly kind: string
  readonly text: string
  readonly url: string | null
}

/** A notification in a recipient's inbox. */
export interface Notification extends Notice {
  readonly id: number
  /** When it was sent, as an ISO string. */
  readonly createdAt: string
  readonly read: boolean
}

/** Who a notification is for: the app's user id. */
export type Recipient = number | string

/** The channels a notification goes to besides the inbox. */
export interface NotifyOptions {
  /** A mail to send the recipient as well. A mail that fails is logged; the inbox keeps the notification. */
  readonly mail?: Mail
  /**
   * The event this notification is for, such as `comment:42`. A second `notify` of the same recipient with the same key
   * adds no entry, publishes no count and sends no mail, so a Job retried after a crash delivers once.
   */
  readonly key?: string
}

/** The app's notifications. */
export interface NotificationsService {
  /** Puts `notice` in `recipient`'s inbox, and sends it to the other channels given. */
  readonly notify: (recipient: Recipient, notice: Notice, options?: NotifyOptions) => Effect.Effect<void>
  /** The newest `limit` notifications of `recipient`'s inbox, newest first. */
  readonly inbox: (recipient: Recipient, limit?: number) => Effect.Effect<ReadonlyArray<Notification>>
  /** How many of `recipient`'s notifications are unread. */
  readonly unread: (recipient: Recipient) => Effect.Effect<number>
  /** Marks every notification of `recipient` read. */
  readonly markAllRead: (recipient: Recipient) => Effect.Effect<void>
}

/** The app's notifications: provided by `notificationsLayer`. */
export class Notifications extends Context.Service<Notifications, NotificationsService>()(
  '@sleekstack/notifications/Notifications',
) {}

const table = (id: string) => `CREATE TABLE IF NOT EXISTS sleek_notifications (
  id ${id},
  recipient TEXT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  url TEXT,
  created_at TEXT NOT NULL,
  read_at TEXT
)`

interface Row {
  readonly id: number
  readonly kind: string
  readonly text: string
  readonly url: string | null
  readonly created_at: string
  readonly read_at: string | null
}

/** The realtime channel of `recipient`'s unread count: `notifications:<recipient>`. */
export const notificationsChannel = (recipient: Recipient) => `notifications:${recipient}`

/**
 * `Notifications` with the inbox in the app's database (table `sleek_notifications`, created when missing). Whenever a
 * recipient's unread count changes, the new count is published on `notificationsChannel(recipient)`.
 */
export const notificationsLayer: Layer.Layer<Notifications, never, Db | Mailer | Realtime> = Layer.effect(
  Notifications,
  Effect.gen(function* () {
    const sql = yield* Db
    const mailer = yield* Mailer
    const realtime = yield* Realtime
    yield* Effect.orDie(sql.unsafe(table(idColumn(sql))))
    // A table from before keys gains its column; the unique index makes each recipient's key count once.
    const keyed = yield* sql
      .onDialectOrElse({
        pg: () => sql`ALTER TABLE sleek_notifications ADD COLUMN IF NOT EXISTS dedupe_key TEXT`.pipe(Effect.as(true)),
        orElse: () =>
          Effect.map(
            sql<{
              n: number
            }>`SELECT count(*) AS n FROM pragma_table_info('sleek_notifications') WHERE name = 'dedupe_key'`,
            ([row]) => Number(row!.n) > 0,
          ),
      })
      .pipe(Effect.orDie)
    if (!keyed) yield* Effect.orDie(sql`ALTER TABLE sleek_notifications ADD COLUMN dedupe_key TEXT`)
    yield* Effect.orDie(
      sql`CREATE UNIQUE INDEX IF NOT EXISTS sleek_notifications_dedupe ON sleek_notifications (recipient, dedupe_key)`,
    )
    const now = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString())
    const unread = (recipient: Recipient) =>
      sql<{ n: number }>`SELECT CAST(COUNT(*) AS INTEGER) AS n FROM sleek_notifications
        WHERE recipient = ${String(recipient)} AND read_at IS NULL`.pipe(
        Effect.map(([row]) => row!.n),
        Effect.orDie,
      )
    const publishUnread = (recipient: Recipient) =>
      Effect.flatMap(unread(recipient), (n) => realtime.publish(notificationsChannel(recipient), n))
    const service: NotificationsService = {
      notify: (recipient, notice, options = {}) =>
        Effect.gen(function* () {
          const added = yield* sql<{ id: number }>`INSERT INTO sleek_notifications ${sql.insert({
            recipient: String(recipient),
            kind: notice.kind,
            text: notice.text,
            url: notice.url,
            created_at: yield* now,
            dedupe_key: options.key ?? null,
          })} ON CONFLICT DO NOTHING RETURNING id`.pipe(Effect.orDie)
          // Delivered before, by an earlier attempt of the same event.
          if (!added.length) return
          yield* publishUnread(recipient)
          if (options.mail)
            yield* mailer
              .send(options.mail)
              .pipe(Effect.catch((e) => Effect.logWarning(`the ${notice.kind} notification mail failed`, e)))
        }),
      inbox: (recipient, limit = 20) =>
        sql<Row>`SELECT * FROM sleek_notifications WHERE recipient = ${String(recipient)}
          ORDER BY id DESC LIMIT ${limit}`.pipe(
          Effect.map((rows) =>
            rows.map((r): Notification => ({
              id: r.id,
              kind: r.kind,
              text: r.text,
              url: r.url,
              createdAt: r.created_at,
              read: r.read_at !== null,
            })),
          ),
          Effect.orDie,
        ),
      unread,
      markAllRead: (recipient) =>
        Effect.flatMap(
          now,
          (at) => sql`UPDATE sleek_notifications SET read_at = ${at}
            WHERE recipient = ${String(recipient)} AND read_at IS NULL`,
        ).pipe(Effect.orDie, Effect.andThen(publishUnread(recipient))),
    }
    return service
  }),
)

/** Notifies `recipient` with the app's `Notifications` (see `NotificationsService.notify`). */
export const notify = (
  recipient: Recipient,
  notice: Notice,
  options?: NotifyOptions,
): Effect.Effect<void, never, Notifications> =>
  Effect.flatMap(Notifications, (n) => n.notify(recipient, notice, options))
