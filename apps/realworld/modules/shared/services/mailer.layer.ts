import { logMailer, smtpMailer } from '@sleekstack/mail'
import { Effect, Layer, Option } from 'effect'
import { conduitConfig } from './config'

/** Mail over SMTP when `CONDUIT_SMTP_URL` is set; else logged, with an HTML preview per mail in `./data/mail`. */
export default Layer.unwrapEffect(
  Effect.gen(function* () {
    const from = yield* conduitConfig.mailFrom
    const smtp = yield* conduitConfig.smtp
    return Option.match(smtp, {
      onNone: () => logMailer({ from, previews: './data/mail' }),
      onSome: (url) => smtpMailer({ from, url }),
    })
  }).pipe(Effect.orDie),
)
