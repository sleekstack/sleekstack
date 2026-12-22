import { renderOgPng } from '@sleekstack/ui-vite/og'
import { Effect } from 'effect'
import sourceSans from './fonts/source-sans-pro-400.ttf?inline'
import titillium from './fonts/titillium-web-700.ttf?inline'

// The fonts are inlined (`?inline` data URLs), so the bundled server carries them with no file beside it.
const bytes = (dataUrl: string) => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
const fonts = [
  { name: 'Titillium Web', data: bytes(titillium), weight: 700 as const },
  { name: 'Source Sans Pro', data: bytes(sourceSans), weight: 400 as const },
]

/** An article's Open Graph card: its title and description on the docs site's card, as a 1200 by 630 PNG. */
export const articleCard = (article: { readonly title: string; readonly description: string }) =>
  Effect.promise(async () => new Uint8Array(await renderOgPng(article, fonts)))
