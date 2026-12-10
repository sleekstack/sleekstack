import { authSecret } from '@sleekstack/auth'
import { conduitConfig } from '../../shared/services/config'

/** The token signing secret: `CONDUIT_SECRET`, with a development fallback; a production boot without it fails. */
export default authSecret(conduitConfig.secret)
