/**
 * Whether a Server Service call may run: its `Origin` is the request's own. Without an `Origin` only a browser's
 * `Sec-Fetch-Site: same-origin` passes, so a client that sends neither is refused.
 */
export const allowedOrigin = (request: Request): boolean => {
  const origin = request.headers.get('origin')
  if (origin === null) return request.headers.get('sec-fetch-site') === 'same-origin'
  return origin === new URL(request.url).origin
}
