import { Config, ConfigProvider, Effect, Layer, Option, Redacted, Result } from 'effect'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import {
  AuthSecret,
  authSecret,
  authorize,
  Forbidden,
  hashPassword,
  policy,
  signOneTime,
  signToken,
  verifyOneTime,
  verifyPassword,
  verifyToken,
} from '../index'

const secret = (value: string) => Layer.succeed(AuthSecret, Redacted.make(value))
const run = <A, E>(effect: Effect.Effect<A, E, AuthSecret>, key = 's') =>
  Effect.runPromise(Effect.provide(effect, Layer.merge(secret(key), TestClock.layer())))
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
  const verify = (token: string, key = 's') => run(Effect.result(verifyToken(token)), key)
  const rejected = (reason: string) => ({
    _tag: 'Failure',
    failure: expect.objectContaining({ _tag: 'InvalidToken', reason }),
  })

  it('names the subject it was signed for', async () => {
    expect(await verify(await run(signToken(7)))).toMatchObject({ _tag: 'Success', success: 7 })
    expect(await verify(await run(signToken('ada')))).toMatchObject({ _tag: 'Success', success: 'ada' })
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
        const fresh = yield* Effect.result(verifyToken(token))
        yield* TestClock.adjust(1000)
        return [fresh._tag, yield* Effect.flip(verifyToken(token))]
      }),
    )
    expect(result).toEqual(['Success', expect.objectContaining({ reason: 'expired' })])
  })
})

describe('authSecret', () => {
  const read = (env: Record<string, string>, name?: string) =>
    Effect.runPromiseExit(
      Effect.map(AuthSecret, Redacted.value).pipe(
        Effect.provide(authSecret(name ? Config.Redacted(name) : undefined)),
        Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnvRecord(env)),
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
      expect(String(await read({}))).toMatch(/AUTH_SECRET/)
    } finally {
      process.env.NODE_ENV = env
    }
  })
})

describe('policy', () => {
  const posts = policy<{ id: number; admin?: boolean }, { authorId: number }>()({
    update: (user, post) => post.authorId === user.id,
    delete: (user, post) => post.authorId === user.id || user.admin === true,
  })

  it('can answers each action by its rule', () => {
    expect([posts.can({ id: 1 }, 'update', { authorId: 1 }), posts.can({ id: 2 }, 'update', { authorId: 1 })]).toEqual([
      true,
      false,
    ])
    expect(posts.can({ id: 2, admin: true }, 'delete', { authorId: 1 })).toBe(true)
  })

  it('authorize fails with Forbidden naming the action', async () => {
    expect(await Effect.runPromise(Effect.flip(authorize(posts, { id: 2 }, 'update', { authorId: 1 })))).toEqual(
      new Forbidden({ action: 'update' }),
    )
    expect(await Effect.runPromise(authorize(posts, { id: 1 }, 'update', { authorId: 1 }))).toBeUndefined()
  })
})

describe('one-time tokens', () => {
  const state = new Map<number, string>([[1, 'hash-a']])
  const verify = (token: string, purpose = 'reset') =>
    verifyOneTime(token, { purpose, state: (sub) => Effect.succeed(Option.fromNullishOr(state.get(sub as number))) })
  const run = <A, E>(effect: Effect.Effect<A, E, AuthSecret>) =>
    Effect.runPromise(Effect.result(effect).pipe(Effect.provide(Layer.merge(secret('s'), TestClock.layer()))))
  const outcome = <A>(e: Result.Result<A, { reason: string }>) => (Result.isSuccess(e) ? e.success : e.failure.reason)

  it('names its subject while the state holds, for its purpose only', async () => {
    const results = await run(
      Effect.gen(function* () {
        const token = yield* signOneTime(1, { purpose: 'reset', state: 'hash-a' })
        return [yield* Effect.result(verify(token)), yield* Effect.result(verify(token, 'verify'))]
      }),
    )
    expect(Result.isSuccess(results) && results.success.map(outcome)).toEqual([1, 'malformed'])
  })

  it('is spent once the state changes, and expires after its ttl', async () => {
    const results = await run(
      Effect.gen(function* () {
        const token = yield* signOneTime(1, { purpose: 'reset', state: 'hash-a', ttl: '1 hour' })
        const expiring = yield* signOneTime(1, { purpose: 'reset', state: 'hash-a', ttl: '1 hour' })
        state.set(1, 'hash-b')
        const spent = yield* Effect.result(verify(token))
        state.set(1, 'hash-a')
        yield* TestClock.adjust('1 hour')
        return [spent, yield* Effect.result(verify(expiring))]
      }),
    )
    expect(Result.isSuccess(results) && results.success.map(outcome)).toEqual(['malformed', 'expired'])
  })
})
