import { join } from 'node:path'

export const publicDir = join(import.meta.dirname, '../public')
export const subsets = [400, 700].flatMap((weight) =>
  ['basic', 'de'].map((group) => `/fonts/conduit-sans-${weight}-${group}.woff2`),
)

export const german = 'Ä Ö Ü ä ö ü ß'
