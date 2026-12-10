import { authSecretFromEnv } from '@sleekstack/auth'

/** The token signing secret: `CONDUIT_SECRET`, with a development fallback; a production boot without it fails. */
export default authSecretFromEnv('CONDUIT_SECRET')
