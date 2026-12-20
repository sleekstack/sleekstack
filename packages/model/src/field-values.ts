const zonedDatetime = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-](\d{2}):(\d{2}))$/

/** Normalize a real zoned instant in the four-digit CE range to UTC milliseconds. */
export const normalizeDatetime = (value: string): string | undefined => {
  const match = zonedDatetime.exec(value)
  if (!match || match[0] !== value) return undefined
  const [, y, m, d, h, min, s, zoneH = '0', zoneMin = '0'] = match
  const year = Number(y)
  const month = Number(m)
  const day = Number(d)
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (year === 0 || day < 1 || day > (days[month - 1] ?? 0)) return undefined
  if (Number(h) > 23 || Number(min) > 59 || Number(s) > 59 || Number(zoneH) > 23 || Number(zoneMin) > 59)
    return undefined
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return undefined
  const utc = new Date(time).toISOString()
  return utc.length === 24 && !utc.startsWith('0000') ? utc : undefined
}

const unsupportedJson = () => new TypeError('Expected JSON data that SQLite and Postgres can both store')
// JSONB rejects NUL and unpaired surrogates, including in object keys.
const invalidString = /[\u0000\uD800-\uDFFF]/u

const visitJson = (value: unknown, ancestors: Set<object>, out?: string[]): void => {
  if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
    out?.push(JSON.stringify(value))
    return
  }
  if (typeof value === 'string') {
    if (invalidString.test(value)) throw unsupportedJson()
    out?.push(JSON.stringify(value))
    return
  }
  if (typeof value !== 'object' || ancestors.has(value)) throw unsupportedJson()

  const array = Array.isArray(value)
  const prototype = Object.getPrototypeOf(value)
  if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null)
    throw unsupportedJson()

  const keys = Reflect.ownKeys(value)
  if (array && keys.length !== value.length + 1) throw unsupportedJson()
  if (!array && out) keys.sort()
  ancestors.add(value)
  out?.push(array ? '[' : '{')
  const length = array ? value.length : keys.length
  for (let i = 0; i < length; i++) {
    const key = array ? String(i) : keys[i]
    if (typeof key !== 'string' || invalidString.test(key)) throw unsupportedJson()
    const property = Object.getOwnPropertyDescriptor(value, key)
    if (!property?.enumerable || !('value' in property)) throw unsupportedJson()
    if (i > 0) out?.push(',')
    if (!array) out?.push(JSON.stringify(key), ':')
    visitJson(property.value, ancestors, out)
  }
  out?.push(array ? ']' : '}')
  ancestors.delete(value)
}

export const isPortableJson = (value: unknown): boolean => {
  try {
    visitJson(value, new Set())
    return true
  } catch {
    return false
  }
}

/** Sort object keys recursively and reject anything that cannot round-trip on both Dialects. */
export const canonicalJson = (value: unknown): string => {
  const out: string[] = []
  visitJson(value, new Set(), out)
  return out.join('')
}
