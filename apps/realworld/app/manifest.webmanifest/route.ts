import { manifest } from '@sleekstack/start'
import { Effect } from 'effect'

/** The web app manifest: Conduit installed as an app opens its home page, in Conduit green. */
export const GET = () =>
  Effect.succeed(
    manifest({
      name: 'Conduit',
      short_name: 'Conduit',
      description: 'A place to share your knowledge.',
      start_url: '/',
      display: 'standalone',
      theme_color: '#5cb85c',
      background_color: '#ffffff',
      icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
    }),
  )
