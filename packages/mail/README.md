# @sleekstack/mail

Mail with JSX bodies, sent over SMTP, logged with previews, or kept in memory. A guide is at [`/docs/mail`](../../apps/docs/content/docs/mail.mdx); `apps/realworld/modules/identity/services/welcome.tsx` is the example.

| Export                                                                                   | What it does                                                                            |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `Mailer`, `MailerService`                                                                | The mailer's Tag: `send(mail)`                                                          |
| `send({ to, subject, body, from })`                                                      | Renders the JSX body to HTML and text, and sends it; a transport failure is `MailError` |
| `smtpMailer({ url, from })`                                                              | Sends over SMTP (nodemailer); `url` is `Redacted`                                       |
| `logMailer({ from, previews })`                                                          | Logs each message; with `previews`, writes it there as an HTML file                     |
| `memoryMailer({ from })`, `SentMail`                                                     | Keeps each message in memory, read from `SentMail`                                      |
| `render`, `makeMailer`, `Transport`                                                      | A mail rendered to a `Message`, and a `Mailer` over a transport of your own             |
| `Mail`, `Message`, `MailError`, `MailerOptions`, `LogMailerOptions`, `SmtpMailerOptions` | The types                                                                               |
