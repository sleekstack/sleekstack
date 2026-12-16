import type { RpcWrap } from '@sleekstack/start'
import { asViewer } from '../modules/identity/services/session'

/** Every RPC method runs as the session cookie's viewer. A stale session cookie reads as anonymous. */
export const wrap: RpcWrap = asViewer
