import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { type Node, renderToString } from '@sleekstack/ui'
import { Context, Data, Effect, Layer, Redacted } from 'effect'
import nodemailer from 'nodemailer'

/** A mail to send: its body is JSX, rendered on the server. */
export interface Mail {
  readonly to: string | ReadonlyArray<string>
  readonly subject: string
  /** The body, such as `<Welcome name="ann" />`. */
  readonly body: Effect.Effect<Node, never, never>
  /** The sender. Default the mailer's `from`. */
  readonly from?: string
}

/** A mail as it leaves: rendered to HTML, with a plain-text copy. */
export interface Message {
  readonly from: string
  readonly to: ReadonlyArray<string>
  readonly subject: string
  readonly html: string
  readonly text: string
}

/** The transport refused or failed to send a message. */
export class MailError extends Data.TaggedError('MailError')<{ readonly cause: unknown }> {}

/** Where messages go: SMTP, the log or memory. */
export type Transport = (message: Message) => Effect.Effect<void, MailError>

/** Sends mail. */
export interface MailerService {
  /** Renders `mail` and sends it. */
  readonly send: (mail: Mail) => Effect.Effect<void, MailError>
}

/** The app's mailer: `smtpMailer`, `logMailer` or `memoryMailer`. */
export class Mailer extends Context.Service<Mailer, MailerService>()('@sleekstack/mail/Mailer') {}

/** The options every mailer takes. */
export interface MailerOptions {
  /** The sender of a mail that names none, such as `Conduit <no-reply@conduit.dev>`. */
  readonly from: string
}

// shortcut: tags dropped and whitespace collapsed; a mail that needs a crafted text part sends its own transport.
const textOf = (html: string) =>
  html
    .replace(/<(br|\/p|\/h\d|\/li|\/tr)\s*\/?>/gi, '\n')
    .replace(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim()

/** `mail` rendered: its body to HTML inside a document, with a plain-text copy. */
export const render = (mail: Mail, options: MailerOptions): Effect.Effect<Message> =>
  Effect.map(
    // Without the hydration markers (`<!--sleek-t-->` between texts): a mail is never hydrated.
    Effect.promise(() =>
      renderToString(mail.body, { layer: Layer.empty }).then((html) => html.replace(/<!--[^]*?-->/g, '')),
    ),
    (body): Message => ({
      from: mail.from ?? options.from,
      to: typeof mail.to === 'string' ? [mail.to] : mail.to,
      subject: mail.subject,
      html: `<!doctype html><html><head><meta charset="utf-8"><title></title></head><body>${body}</body></html>`,
      text: textOf(body),
    }),
  )

/** A `Mailer` over `transport`. */
export const makeMailer = (transport: Transport, options: MailerOptions): MailerService => ({
  send: (mail) => Effect.flatMap(render(mail, options), transport),
})

/** A message's mail as it is put in the log and on its preview's title. */
const summary = (message: Message) => `mail to ${message.to.join(', ')}: ${message.subject}`

/** The options of `logMailer`. */
export interface LogMailerOptions extends MailerOptions {
  /** A folder each message is written to as an HTML file, to open in a browser. Default none. */
  readonly previews?: string
}

/** A `Mailer` that sends nothing: each message is logged at `Info` and, with `previews`, written there as HTML. */
export const logMailer = (options: LogMailerOptions): Layer.Layer<Mailer> =>
  Layer.succeed(
    Mailer,
    makeMailer(
      (message) =>
        Effect.gen(function* () {
          if (!options.previews) return yield* Effect.logInfo(summary(message))
          const file = path.resolve(
            options.previews,
            `${Date.now()}-${message.subject.replace(/[^\w-]+/g, '-').slice(0, 60)}.html`,
          )
          yield* Effect.tryPromise({
            try: () => mkdir(options.previews!, { recursive: true }).then(() => writeFile(file, message.html)),
            catch: (cause) => new MailError({ cause }),
          })
          yield* Effect.logInfo(`${summary(message)} (preview: ${file})`)
        }),
      options,
    ),
  )

/** The messages a `memoryMailer` sent, oldest first. */
export class SentMail extends Context.Service<SentMail, ReadonlyArray<Message>>()('@sleekstack/mail/SentMail') {}

/** A `Mailer` that keeps every message in memory, read from `SentMail`: for tests. */
export const memoryMailer = (options: MailerOptions): Layer.Layer<Mailer | SentMail> =>
  Layer.suspend(() => {
    const sent: Message[] = []
    return Layer.merge(
      Layer.succeed(
        Mailer,
        makeMailer((message) => Effect.sync(() => void sent.push(message)), options),
      ),
      Layer.succeed(SentMail, sent),
    )
  })

/** The options of `smtpMailer`. */
export interface SmtpMailerOptions extends MailerOptions {
  /** The server, as `smtp://user:password@host:587` or `smtps://...:465`. A secret: it holds the password. */
  readonly url: Redacted.Redacted<string>
}

/** A `Mailer` that sends over SMTP; the connection closes with the Layer's scope. */
export const smtpMailer = (options: SmtpMailerOptions): Layer.Layer<Mailer> =>
  Layer.effect(
    Mailer,
    Effect.map(
      Effect.acquireRelease(
        Effect.sync(() => nodemailer.createTransport(Redacted.value(options.url))),
        (transport) => Effect.sync(() => transport.close()),
      ),
      (transport) =>
        makeMailer(
          (message) =>
            Effect.tryPromise({
              try: () =>
                transport.sendMail({
                  from: message.from,
                  to: [...message.to],
                  subject: message.subject,
                  html: message.html,
                  text: message.text,
                }),
              catch: (cause) => new MailError({ cause }),
            }),
          options,
        ),
    ),
  )

/** Renders `mail` and sends it with the app's `Mailer`. */
export const send = (mail: Mail): Effect.Effect<void, MailError, Mailer> =>
  Effect.flatMap(Mailer, (mailer) => mailer.send(mail))
