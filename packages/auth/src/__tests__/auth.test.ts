import { ConfigProvider, Effect, Layer, Redacted, TestClock, TestContext } from 'effect'
import { describe, expect, it } from 'vitest'
import { AuthSecret, authSecretFromEnv, hashPassword, signToken, verifyPassword, verifyToken } from '../index'

const secret = (value: string) => Layer.succeed(AuthSecret, Redacted.make(value))
const run = <A, E>(effect: Effect.Effect<A, E, AuthSecret>, key = 's') =>
  Effect.runPromise(Effect.provide(effect, Layer.merge(secret(key), TestContext.TestContext)))
const DAY = 24 * 60 * 60 * 1000

describe('passwords', () => {
  it('verifies the right password and rejects a wrong one or a malformed hash', async () => {
    const stored = await run(hashPassword('secret123'))
    expect(stored).toMatch(/^scrypt\$/)
    expect(await run(verifyPassword('secret123', stored))).toBe(true)
    expect(await run(verifyPassword('secret124', stored))).toBe(false)
    expect(await run(verifyPassword('secret123', 'plain'))).toBe(false)
  })
})

describe('tokens', () => {
  const verify = (token: string, key = 's') => run(Effect.either(verifyToken(token)), key)
  const rejected = (reason: string) => ({
    _tag: 'Left',
    left: expect.objectContaining({ _tag: 'InvalidToken', reason }),
  })

  it('names the subject it was signed for', async () => {
    expect(await verify(await run(signToken(7)))).toMatchObject({ _tag: 'Right', right: 7 })
    expect(await verify(await run(signToken('ada')))).toMatchObject({ _tag: 'Right', right: 'ada' })
  })

  it('rejects a tampered payload, another secret and garbage', async () => {
    const [header, payload, sig] = (await run(signToken(7))).split('.')
    const forged = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload!, 'base64url').toString()), sub: 8 }),
    ).toString('base64url')
    expect(await verify(`${header}.${forged}.${sig}`)).toMatchObject(rejected('malformed'))
    expect(await verify(`${header}.${payload}.${sig}`, 'other')).toMatchObject(rejected('malformed'))
    expect(await verify('not-a-token')).toMatchObject(rejected('malformed'))
  })

  it('expires after its ttl, on the injected clock', async () => {
    const result = await run(
      Effect.gen(function* () {
        const token = yield* signToken(7, { ttl: '1 day' })
        yield* TestClock.adjust(DAY - 1000)
        const fresh = yield* Effect.either(verifyToken(token))
        yield* TestClock.adjust(1000)
        return [fresh._tag, yield* Effect.flip(verifyToken(token))]
      }),
    )
    expect(result).toEqual(['Right', expect.objectContaining({ reason: 'expired' })])
  })
})

describe('authSecretFromEnv', () => {
  const read = (env: Record<string, string>, name?: string) =>
    Effect.runPromiseExit(
      Effect.map(AuthSecret, Redacted.value).pipe(
        Effect.provide(authSecretFromEnv(name)),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(env)))),
      ),
    )

  it('reads the variable, and falls back outside production', async () => {
    expect(await read({ APP_SECRET: 'x' }, 'APP_SECRET')).toMatchObject({ _tag: 'Success', value: 'x' })
    expect(await read({})).toMatchObject({ _tag: 'Success', value: expect.any(String) })
  })

  it('fails a production boot without it', async () => {
    const env = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      expect(String(await read({}))).toMatch(/AUTH_SECRET must be set in production/)
    } finally {
      process.env.NODE_ENV = env
    }
  })
})
