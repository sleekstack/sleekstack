import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const publicDir = join(import.meta.dirname, '../public')
export const subsets = [400, 700].flatMap((weight) =>
  ['basic', 'de'].map((group) => `/fonts/source-sans-pro-${weight}-${group}.woff2`),
)
export const supplied = subsets.some((src) => existsSync(join(publicDir, src)))
export const german = 'Ä Ö Ü ä ö ü ß'
