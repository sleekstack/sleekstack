import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { Effect, Schema } from 'effect'

const KEY_LENGTH = 64

/** Node's scrypt default: what a hash written before its cost was stored used. */
const LEGACY_COST = 16_384

/** How `hashPassword` hashes: scrypt's CPU and memory `cost` (a power of two), 16 384 by default. */
export interface HashOptions {
  readonly cost?: number
}

const derive = (password: string, salt: Buffer, cost: number) =>
  Effect.callback<Buffer>((resume) =>
    // Memory grows with the cost (128 bytes per unit, times 8): allow twice what it needs.
    scrypt(password, salt, KEY_LENGTH, { N: cost, maxmem: 256 * 8 * cost + 1024 * 1024 }, (error, key) =>
      resume(error ? Effect.die(error) : Effect.succeed(key)),
    ),
  )

/** Constant-time equality, so a comparison's duration says nothing about where two values differ. */
export const timingSafeEqualBuffers = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b)

/** The cost, salt and key of a stored hash: `scrypt$<cost>$<salt>$<key>`, or the older `scrypt$<salt>$<key>`. */
const parse = (stored: string) => {
  const parts = stored.split('$')
  if (parts[0] !== 'scrypt') return undefined
  const [cost, salt, key] = parts.length === 3 ? [String(LEGACY_COST), parts[1], parts[2]] : parts.slice(1)
  const n = Number(cost)
  if (parts.length > 4 || !salt || !key || !Number.isInteger(n) || n < 2 || (n & (n - 1)) !== 0) return undefined
  return { cost: n, salt, key, legacy: parts.length === 3 }
}

/** A salted scrypt hash of `password`, stored as `scrypt$<cost>$<salt>$<key>` (base64). */
export const hashPassword = (password: string, options: HashOptions = {}): Effect.Effect<string> =>
  Effect.gen(function* () {
    const cost = options.cost ?? LEGACY_COST
    const salt = randomBytes(16)
    const key = yield* derive(password, salt, cost)
    return `scrypt$${cost}$${salt.toString('base64')}$${key.toString('base64')}`
  })

/** Whether `password` matches a `hashPassword` result, of any cost; a malformed hash matches nothing. */
export const verifyPassword = (password: string, stored: string): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    const parsed = parse(stored)
    if (!parsed) return false
    const key = yield* derive(password, Buffer.from(parsed.salt, 'base64'), parsed.cost)
    return timingSafeEqualBuffers(key, Buffer.from(parsed.key, 'base64'))
  })

/**
 * Whether a stored hash was made otherwise than `hashPassword` with `options` would make it now: an older format or
 * another cost. After a successful sign-in, hash the password again and store it in place of the old hash.
 */
export const needsRehash = (stored: string, options: HashOptions = {}): boolean => {
  const parsed = parse(stored)
  return !parsed || parsed.legacy || parsed.cost !== (options.cost ?? LEGACY_COST)
}

/** The rules of `passwordRule`: the shortest and longest password, in UTF-16 code units. */
export interface PasswordRules {
  readonly min?: number
  readonly max?: number
}

/**
 * A password's Schema with opt-in length rules, for a registration or a password change: `min` and `max` each fail
 * with their own message. Without rules it is any string.
 */
export const passwordRule = ({ min, max }: PasswordRules = {}) => {
  const checks = [
    ...(min === undefined ? [] : [Schema.isMinLength(min, { message: `must be at least ${min} characters` })]),
    ...(max === undefined ? [] : [Schema.isMaxLength(max, { message: `must be at most ${max} characters` })]),
  ]
  const [first, ...rest] = checks
  return first ? Schema.String.check(first, ...rest) : Schema.String
}
