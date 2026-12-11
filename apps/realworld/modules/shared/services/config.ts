import { Config } from 'effect'

/**
 * The app's settings, read with Effect `Config` from the environment when a Layer is built: the `.env` files in dev
 * (`.env.example` lists them), the real environment in production. Secrets are `Redacted`, so they never print.
 */
export const conduitConfig = {
  /** The database: a SQLite file (`:memory:` in tests), or a `postgres://` URL. */
  database: Config.string('CONDUIT_DB').pipe(Config.withDefault('./data/conduit.db')),
  /** The token signing secret; a production boot without it fails. */
  secret: Config.redacted('CONDUIT_SECRET'),
  /** Where the app is served, for the links in mail: public, so the browser has it too (`modules/shared/site.ts`). */
  url: Config.string('PUBLIC_CONDUIT_URL').pipe(Config.withDefault('http://localhost:5173')),
  /** The sender of the app's mail. */
  mailFrom: Config.string('CONDUIT_MAIL_FROM').pipe(Config.withDefault('Conduit <no-reply@conduit.test>')),
  /** The folder uploaded files are kept in. */
  uploads: Config.string('CONDUIT_UPLOADS').pipe(Config.withDefault('./data/uploads')),
  /** The SMTP server (`smtp://user:password@host:587`); without it mail is logged and previewed in `./data/mail`. */
  smtp: Config.option(Config.redacted('CONDUIT_SMTP_URL')),
}
