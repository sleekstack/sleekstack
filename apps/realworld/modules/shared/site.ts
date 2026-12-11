/**
 * Where the app is served: `PUBLIC_CONDUIT_URL`, a public variable, so the browser build has it too and the head's
 * absolute links hydrate unchanged. The server's `conduitConfig.url` reads the same variable.
 */
export const siteUrl: string = import.meta.env.PUBLIC_CONDUIT_URL ?? 'http://localhost:5173'
