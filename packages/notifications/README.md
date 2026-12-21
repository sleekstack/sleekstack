# @sleekstack/notifications

One notification to a user's inbox, in the app's database, and by mail. A guide is at [`/docs/notifications`](../../apps/docs/content/docs/notifications.mdx); `apps/realworld/modules/comments/services/notify-comment.tsx` is the example.

| Export                                                 | What it does                                                                                                   |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `notificationsLayer`                                   | `Notifications` over the database (`sleek_notifications`), the `Mailer` and `Realtime`                         |
| `notificationsChannel(recipient)`                      | Best-effort signal for the recipient. Read `unread` for the saved count, including after a missed publication. |
| `Notifications`, `NotificationsService`                | The Tag: `notify`, `inbox`, `unread` and `markAllRead`                                                         |
| `notify(recipient, notice, { mail })`                  | Into the recipient's inbox, and by mail when given (a failed mail is logged)                                   |
| `Notice`, `Notification`, `NotifyOptions`, `Recipient` | What a notification says, one in the inbox, the channels, and who it is for                                    |
