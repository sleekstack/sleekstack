import { languages } from '@sleekstack/i18n/server'
import { table } from 'virtual:sleekstack/routes'

/** English at `/`, German under `/de`; the footer's switch saves the choice in `conduit_lang`. */
export const language = languages({
  locales: ['en', 'de'],
  bases: { en: '', de: '/de' },
  cookie: 'conduit_lang',
  table,
})
