import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { Effect } from 'effect'

const KEY_LENGTH = 64

const derive = (password: string, salt: Buffer) =>
  Effect.callback<Buffer>((resume) =>
    scrypt(password, salt, KEY_LENGTH, (error, key) => resume(error ? Effect.die(error) : Effect.succeed(key))),
  )

/** Constant-time equality, so a comparison's duration says nothing about where two values differ. */
export const timingSafeEqualBuffers = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b)

/** A salted scrypt hash of `password`, stored as `scrypt$<salt>$<key>` (base64). */
export const hashPassword = (password: string): Effect.Effect<string> =>
  Effect.gen(function* () {
    const salt = randomBytes(16)
    const key = yield* derive(password, salt)
    return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`
  })

/** Whether `password` matches a `hashPassword` result; a malformed hash matches nothing. */
export const verifyPassword = (password: string, stored: string): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    const [scheme, salt, key, ...rest] = stored.split('$')
    if (scheme !== 'scrypt' || !salt || !key || rest.length) return false
    return timingSafeEqualBuffers(yield* derive(password, Buffer.from(salt, 'base64')), Buffer.from(key, 'base64'))
  })
