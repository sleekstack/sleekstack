import { PublicValueError, resolvePublicValues } from '@sleekstack/start'
import { remoteImagePolicy } from '@sleekstack/storage'
import { Config, ConfigProvider, Effect, Result } from 'effect'
import { publicDeclarations, siteDomains } from '../site'

// Web, Worker and CLI all load this module before acquiring their service Layers.
export const deployment = resolvePublicValues(publicDeclarations, 'PUBLIC_CONDUIT_URL').pipe(
  Effect.flatMap((snapshot) =>
    Effect.gen(function* () {
      const localeDomains = yield* Effect.try({
        try: () => siteDomains(snapshot.values),
        catch: () => new PublicValueError({ key: 'PUBLIC_CONDUIT_DE_URL', reason: 'invalid' }),
      })
      if (localeDomains && (yield* Config.String('SLEEK_PUBLIC_ORIGIN').pipe(Config.withDefault(''))))
        return yield* new PublicValueError({ key: 'SLEEK_PUBLIC_ORIGIN', reason: 'conflicting-origin' })
      return Object.freeze({ ...snapshot, localeDomains })
    }),
  ),
  Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ preserveEmptyStrings: true })),
  Effect.result,
  Effect.runSync,
  Result.getOrThrow,
)

/**
 * The app's settings, read with Effect `Config` from the environment when a Layer is built: the `.env` files in dev
 * (`.env.example` lists them), the real environment in production. Secrets are `Redacted`, so they never print.
 */
export const conduitConfig = {
  /** The database: a SQLite file (`:memory:` in tests), or a `postgres://` URL. */
  database: Config.String('CONDUIT_DB').pipe(Config.withDefault('./data/conduit.db')),
  realtime: Config.option(Config.Redacted('CONDUIT_REALTIME_POSTGRES_URL')),
  /** The token signing secret; a production boot without it fails. */
  secret: Config.Redacted('CONDUIT_SECRET'),
  /** Where the app is served, for the links in mail: public, so the browser has it too (`modules/shared/site.ts`). */
  url: Config.succeed(deployment.values.PUBLIC_CONDUIT_URL),
  /** The sender of the app's mail. */
  mailFrom: Config.String('CONDUIT_MAIL_FROM').pipe(Config.withDefault('Conduit <no-reply@conduit.test>')),
  /** The folder uploaded files are kept in. */
  uploads: Config.String('CONDUIT_UPLOADS').pipe(Config.withDefault('./data/uploads')),
  /**
   * The S3 bucket uploaded files are kept in instead, when set. The SDK reads the rest from its own environment:
   * `AWS_REGION`, `AWS_ENDPOINT_URL_S3` for an S3-compatible service, and the credentials.
   */
  s3: Config.all({
    bucket: Config.option(Config.String('CONDUIT_S3_BUCKET')),
    /** Bucket in the path, not the host name: what most S3-compatible services need. */
    pathStyle: Config.Boolean('CONDUIT_S3_PATH_STYLE').pipe(Config.withDefault(false)),
  }),
  avatars: Config.all({
    origins: Config.String('CONDUIT_AVATAR_ORIGINS').pipe(Config.withDefault('')),
    maxBytes: Config.Int('CONDUIT_AVATAR_MAX_BYTES').pipe(Config.withDefault(2097152)),
    maxPixels: Config.Int('CONDUIT_AVATAR_MAX_PIXELS').pipe(Config.withDefault(4000000)),
    timeoutMs: Config.Int('CONDUIT_AVATAR_TIMEOUT_MS').pipe(Config.withDefault(3000)),
  }),
  /** The SMTP server (`smtp://user:password@host:587`); without it mail is logged and previewed in `./data/mail`. */
  smtp: Config.option(Config.Redacted('CONDUIT_SMTP_URL')),
}

// The server acquires service Layers lazily, after it starts listening.
export const avatarPolicy = conduitConfig.avatars.pipe(
  Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ preserveEmptyStrings: true })),
  Effect.flatMap((settings) =>
    Effect.try(() =>
      remoteImagePolicy({
        ...settings,
        origins: settings.origins === '' ? [] : settings.origins.split(',').map((origin) => origin.trim()),
      }),
    ),
  ),
  Effect.mapError(() => new Error('Invalid CONDUIT_AVATAR settings')),
  Effect.runSync,
)
