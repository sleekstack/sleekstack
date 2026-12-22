import { AuthSecret } from '@sleekstack/auth'
import { Storage } from '@sleekstack/storage'
import { admitAvatar } from '../modules/identity/services/avatar'
import { eventsLayer, listen } from '@sleekstack/events'
import { Effect, Layer, Option, Redacted } from 'effect'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import { actingAs, run, identity, storageRuns, updateUser } from './support'
import { UserFollowed, UserRegistered, Viewer } from '../modules/identity'
import { Db } from '../modules/shared/services/db'
import { FollowRepository } from '../modules/identity/services/follow-repository'
import { UserRepository } from '../modules/identity/services/user-repository'
import { Identity } from '../modules/identity/services/identity'

const currentUser = identity.current()
const follow = identity.follow
const login = identity.login
const profile = identity.profile
const publicPicture = identity.publicPicture
const register = identity.register
const revokeSessions = identity.revokeSessions()
const unfollow = identity.unfollow

const DAY = 24 * 60 * 60 * 1000

const failure = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.flip(effect)

const alice = { username: 'alice', email: 'alice@x.io', password: 'secret1' }
const bob = { username: 'bob', email: 'bob@x.io', password: 'secret2' }

describe.each(Object.entries(storageRuns))('avatar ownership on %s', (_, run) => {
  const file = { name: 'a.gif', extension: 'gif', type: 'image/gif', data: new TextEncoder().encode('GIF89a') }
  it('resets the viewer allowance after an hour', async () => {
    await run(function* () {
      const user = yield* register(alice)
      const charge = actingAs(user.token)(admitAvatar)
      for (let i = 0; i < 10; i++) yield* charge
      expect((yield* Effect.flip(charge))._tag).toBe('TooManyRequests')
      yield* TestClock.adjust('1 hour')
      yield* charge
    })
  })
  it.each(['put', 'interrupt', 'db', 'signing'])('compensates a failed %s after writing bytes', async (fault) => {
    await run(function* () {
      const user = yield* register(alice)
      const as = actingAs(user.token)
      const before = yield* as(updateUser({}, file))
      const storage = yield* Storage
      const sql = yield* Db
      if (fault === 'db')
        yield* sql`CREATE TRIGGER broken BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT, 'failed'); END`
      const secret = Redacted.make('test signing key')
      if (fault === 'signing') Redacted.wipeUnsafe(secret)
      const save =
        fault === 'signing'
          ? updateUser({ password: 'changed', bio: 'changed' }, file).pipe(Effect.provideService(AuthSecret, secret))
          : updateUser({ bio: 'changed' }, file)
      let staged = ''
      const result = yield* Effect.exit(
        as(save).pipe(
          Effect.provideService(Storage, {
            ...storage,
            put: (key, data) => {
              staged = key
              return Effect.andThen(
                storage.put(key, data),
                fault === 'put' ? Effect.die('disk') : fault === 'interrupt' ? Effect.interrupt : Effect.void,
              )
            },
          }),
        ),
      )
      expect(result._tag).toBe('Failure')
      expect(staged).toMatch(/^avatars\//)
      expect(yield* storage.get(staged)).toEqual(Option.none())
      expect(yield* as(currentUser)).toEqual(before)
    })
  })
  it('refreshes the Session before retiring the owned picture and never deletes linked URLs', async () => {
    await run(function* () {
      const user = yield* register(alice)
      const as = actingAs(user.token)
      const linked = 'https://example.org/a.png'
      yield* as(updateUser({ image: linked }))
      const events: string[] = []
      const storage = yield* Storage
      const save = as(
        updateUser({}, file, () =>
          Effect.sync(() => {
            events.push('session')
          }),
        ),
      ).pipe(
        Effect.provideService(Storage, {
          ...storage,
          delete: (key) =>
            Effect.andThen(
              Effect.sync(() => events.push(key)),
              storage.delete(key),
            ),
        }),
      )
      const first = yield* save
      yield* save
      expect(events).toEqual(['session', 'session', first.image!.slice(storage.url('').length)])
    })
  })
  it('retires all superseded keys after concurrent saves and retries a failed delete', async () => {
    await run(function* () {
      const user = yield* register(alice)
      const as = actingAs(user.token)
      const storage = yield* Storage
      let deletes = 0
      const save = as(updateUser({}, file)).pipe(
        Effect.provideService(Storage, {
          ...storage,
          delete: (key) => Effect.suspend(() => (++deletes === 1 ? Effect.die('disk') : storage.delete(key))),
        }),
      )
      const first = yield* save
      const others = yield* Effect.all([save, save], { concurrency: 'unbounded' })
      const current = yield* as(currentUser)
      for (const account of [first, ...others]) {
        const key = account.image!.slice(storage.url('').length)
        expect(Option.isSome(yield* storage.get(key))).toBe(account.image === current.image)
      }
      expect(deletes).toBe(3)
    })
  })
})

describe('register and login', () => {
  it('replaces a hash made with older settings at the next login, without ending a session', async () => {
    const result = await run(function* () {
      const user = yield* register(alice)
      const db = yield* Db
      const [{ password_hash: stored }] = yield* db<{ password_hash: string }>`SELECT password_hash FROM users`
      // The format before the cost was stored: the same key at the default cost.
      const [, , salt, key] = stored.split('$')
      yield* db`UPDATE users SET password_hash = ${`scrypt$${salt}$${key}`}`
      const signedIn = yield* login({ email: alice.email, password: alice.password })
      const [{ password_hash: rehashed }] = yield* db<{ password_hash: string }>`SELECT password_hash FROM users`
      const again = yield* login({ email: alice.email, password: alice.password })
      return { signedIn, rehashed, again, current: yield* actingAs(user.token)(currentUser) }
    })
    expect(result.rehashed).toMatch(/^scrypt\$16384\$/)
    expect(result.again.username).toBe('alice')
    expect(result.current.username).toBe('alice')
  })

  it('registers, signs in by email in any case, and the token resolves to the user', async () => {
    const [registered, signedIn, current] = await run(function* () {
      const user = yield* register(alice)
      const again = yield* login({ email: 'ALICE@x.io', password: alice.password })
      return [user, again, yield* actingAs(again.token)(currentUser)] as const
    })
    expect(registered).toMatchObject({ username: 'alice', email: 'alice@x.io', bio: null, image: null })
    expect(signedIn.username).toBe('alice')
    expect(current).toEqual({ ...signedIn })
  })

  it.each([
    [alice, { email: 'taken', username: 'taken' }],
    [{ ...bob, username: alice.username }, { username: 'taken' }],
    [{ ...bob, password: '' }, { password: 'blank' }],
  ] as const)('rejects without another write, then accepts one correction: %j', async (input, reasons) => {
    const result = await run(function* () {
      const sql = yield* Db
      const count = () => sql<{ n: number }>`SELECT count(*) AS n FROM users`.pipe(Effect.orDie)
      yield* register(alice)
      const rejected = yield* failure(register(input))
      const before = yield* count()
      yield* register(bob)
      return { rejected, before, after: yield* count() }
    })
    expect(result).toMatchObject({ rejected: { reasons }, before: [{ n: 1 }], after: [{ n: 2 }] })
  })

  it.each([
    [
      'blank fields',
      { username: ' ', email: '', password: '' },
      { username: ["can't be blank"], email: ["can't be blank"], password: ["can't be blank"] },
    ],
    ['a taken email in another case', { ...bob, email: 'Alice@X.io' }, { email: ['has already been taken'] }],
    ['a taken username in another case', { ...bob, username: 'ALICE' }, { username: ['has already been taken'] }],
  ])('rejects %s with field errors', async (_, input, errors) => {
    const error = await run(Effect.andThen(register(alice), failure(register(input))))
    expect(error).toMatchObject({ _tag: 'ValidationError', errors })
  })

  it.each([
    [
      'a wrong password',
      { email: alice.email, password: 'nope' },
      { _tag: 'Forbidden', errors: { 'email or password': ['is invalid'] } },
    ],
    [
      'an unknown email',
      { email: 'who@x.io', password: alice.password },
      { _tag: 'Forbidden', errors: { 'email or password': ['is invalid'] } },
    ],
    [
      'blank fields',
      { email: '', password: '' },
      { _tag: 'ValidationError', errors: { email: ["can't be blank"], password: ["can't be blank"] } },
    ],
  ])('refuses a login with %s', async (_, input, expected) => {
    expect(await run(Effect.andThen(register(alice), failure(login(input))))).toMatchObject(expected)
  })
})

describe('updateUser', () => {
  it('changes only the given fields; an empty password keeps the old one', async () => {
    const [updated, oldPassword] = await run(function* () {
      const { token } = yield* register(alice)
      const updated = yield* actingAs(token)(updateUser({ bio: 'hi', password: '' }))
      return [updated, yield* login({ email: alice.email, password: alice.password })] as const
    })
    expect(updated).toMatchObject({ username: 'alice', email: 'alice@x.io', bio: 'hi', image: null })
    expect(oldPassword.username).toBe('alice')
  })

  it('keeps the public picture across a rename and clears it on explicit null', async () => {
    const image = 'https://example.org/a.png'
    const pictures = await run(function* () {
      const { token } = yield* register(alice)
      const me = actingAs(token)
      yield* me(updateUser({ image }))
      yield* me(updateUser({ username: "  O'Neil  " }))
      const before = yield* publicPicture("o'neil")
      yield* me(updateUser({ image: null }))
      return [before, yield* publicPicture("o'neil")]
    })
    expect(pictures).toEqual([image, null])
  })

  it('sets a new password and lets a user change the case of their own username', async () => {
    const user = await run(function* () {
      const { token } = yield* register(alice)
      yield* actingAs(token)(updateUser({ username: 'Alice', password: 'fresh' }))
      return yield* login({ email: alice.email, password: 'fresh' })
    })
    expect(user.username).toBe('Alice')
  })

  it.each([
    [
      'a username another user holds',
      { username: 'BOB' },
      { _tag: 'ValidationError', errors: { username: ['has already been taken'] } },
    ],
    ['a blank email', { email: ' ' }, { _tag: 'ValidationError', errors: { email: ["can't be blank"] } }],
    [
      'a whitespace password',
      { password: '   ' },
      { _tag: 'ValidationError', errors: { password: ["can't be blank"] } },
    ],
  ])('rejects %s', async (_, input, expected) => {
    const error = await run(function* () {
      yield* register(bob)
      const { token } = yield* register(alice)
      return yield* failure(actingAs(token)(updateUser(input)))
    })
    expect(error).toMatchObject(expected)
  })

  it('keeps a concurrent update to another field', async () => {
    const user = await run(function* () {
      const { token } = yield* register(alice)
      const me = actingAs(token)
      const [changed] = yield* Effect.all([me(updateUser({ password: 'fresh' })), me(updateUser({ bio: 'hi' }))], {
        concurrency: 'unbounded',
      })
      return yield* actingAs(changed.token)(currentUser)
    })
    expect(user.bio).toBe('hi')
  })

  it('needs a signed-in viewer', async () => {
    expect(await run(failure(actingAs(undefined)(updateUser({ bio: 'x' }))))).toMatchObject({ _tag: 'Unauthorized' })
  })

  it('a new password ends every other session; the answer carries a token that works', async () => {
    const seen = await run(function* () {
      const { token } = yield* register(alice)
      const elsewhere = (yield* login({ email: alice.email, password: alice.password })).token
      const bio = yield* actingAs(token)(updateUser({ bio: 'same epoch' }))
      const changed = yield* actingAs(token)(updateUser({ password: 'fresh1' }))
      return [
        yield* Effect.flip(actingAs(token)(currentUser)),
        yield* actingAs(changed.token)(currentUser),
        yield* Effect.flip(actingAs(elsewhere)(currentUser)),
        bio.token === token,
      ]
    })
    // Another field keeps the token; the old one and the other device's are refused.
    expect(seen).toMatchObject([{ _tag: 'Unauthorized' }, { bio: 'same epoch' }, { _tag: 'Unauthorized' }, true])
  })
})

describe('signing out', () => {
  it('ends every session of the viewer: each of their tokens is refused, and another user keeps theirs', async () => {
    const [mine, theirs] = await run(function* () {
      const { token } = yield* register(alice)
      const bob = yield* register({ username: 'bob', email: 'bob@x.io', password: 'secret1' })
      const elsewhere = (yield* login({ email: alice.email, password: alice.password })).token
      yield* actingAs(token)(revokeSessions)
      return [yield* Effect.flip(actingAs(elsewhere)(currentUser)), yield* actingAs(bob.token)(currentUser)]
    })
    expect([mine, theirs]).toMatchObject([{ _tag: 'Unauthorized' }, { username: 'bob' }])
  })
})

describe('profiles and follows', () => {
  it('follows and unfollows idempotently, as the viewer sees it', async () => {
    const seen = await run(function* () {
      yield* register(bob)
      const { token } = yield* register(alice)
      const me = actingAs(token)
      return [
        (yield* actingAs(undefined)(profile('BOB'))).following,
        (yield* me(follow('bob'))).following,
        (yield* me(follow('bob'))).following,
        (yield* me(profile('bob'))).following,
        (yield* me(unfollow('bob'))).following,
        (yield* me(unfollow('bob'))).following,
      ]
    })
    expect(seen).toEqual([false, true, true, true, false, false])
  })

  it.each([
    ['following yourself', (token: string) => actingAs(token)(follow('alice')), 'ValidationError'],
    ['an unknown username', (token: string) => actingAs(token)(profile('nobody')), 'NotFound'],
    ['following anonymously', () => actingAs(undefined)(follow('alice')), 'Unauthorized'],
  ])('rejects %s', async (_, op, tag) => {
    const error = await run(Effect.flatMap(register(alice), ({ token }) => failure(op(token))))
    expect(error._tag).toBe(tag)
  })
})

describe('the Account persistence model', () => {
  it('returns each enabled digest reader once and looks up only their email', async () => {
    await run(function* () {
      const { token } = yield* register(alice)
      yield* register(bob)
      yield* register({ ...bob, username: 'carol', email: 'carol@x.io' })
      const users = yield* UserRepository
      const me = actingAs(token)
      yield* me(follow('bob'))
      yield* me(follow('carol'))
      const viewer = Option.getOrThrow(yield* me(Viewer))
      expect(yield* (yield* FollowRepository).digestReaders()).toEqual([{ id: viewer.id }])
      expect(yield* users.digestEmail(viewer.id)).toBe(alice.email)
      expect(yield* users.digestEmail(-1)).toBeUndefined()
      expect(yield* me(identity.weeklyDigest())).toBe(true)
      const service = yield* Identity
      const saved = yield* me(
        Effect.gen(function* () {
          return yield* service.updateUser({}, undefined, undefined, false)
        }),
      )
      expect(saved).not.toHaveProperty('weeklyDigest')
      expect(yield* me(identity.weeklyDigest())).toBe(false)
      expect(yield* (yield* FollowRepository).digestReaders()).toEqual([])
      expect(yield* users.digestEmail(viewer.id)).toBeUndefined()
      expect(yield* users.email(viewer.id)).toBe(alice.email)
    })
  })

  it('does not confirm an email when its spelling differs from the verified link state', async () => {
    await run(function* () {
      const { token } = yield* register(alice)
      const me = actingAs(token)
      const { id } = Option.getOrThrow(yield* me(Viewer))
      const users = yield* UserRepository
      const state = (yield* users.emailVerification(id))!
      yield* me(updateUser({ email: alice.email.toUpperCase() }))
      expect(yield* users.confirmEmail(id, state, new Date(0).toISOString())).toBe(false)
      expect(yield* users.emailVerification(id)).toMatchObject({ emailVerifiedAt: null })
    })
  })
})

describe('Viewer', () => {
  const resolve = (token: string | undefined) => Effect.result(actingAs(token)(Viewer))

  it('resolves a valid token to its user and no token to anonymous', async () => {
    const [signedIn, anonymous] = await run(function* () {
      const { token } = yield* register(alice)
      return [yield* resolve(token), yield* resolve(undefined)] as const
    })
    expect(signedIn).toMatchObject({ _tag: 'Success', success: Option.some({ id: 1 }) })
    expect(anonymous).toMatchObject({ _tag: 'Success', success: Option.none() })
  })

  it.each([
    ['tampered', (token: string) => Effect.succeed(`${token.slice(0, -2)}xx`)],
    ['expired', (token: string) => Effect.as(TestClock.adjust(30 * DAY), token)],
    [
      'deleted-user',
      (token: string) =>
        Effect.as(
          Effect.flatMap(Db, (sql) => Effect.orDie(sql`DELETE FROM users`)),
          token,
        ),
    ],
  ])('rejects a %s token as Unauthorized', async (_, spoil) => {
    const result = await run(function* () {
      const { token } = yield* register(alice)
      return yield* resolve(yield* spoil(token))
    })
    expect(result).toMatchObject({ _tag: 'Failure', failure: { _tag: 'Unauthorized' } })
  })
})

describe('events', () => {
  it('register publishes UserRegistered, and a new follow UserFollowed once', async () => {
    const seen: string[] = []
    const record = (line: string) => Effect.sync(() => void seen.push(line))
    const listeners = Layer.mergeAll(
      listen(UserRegistered, (e) => record(`registered ${e.username}`)),
      listen(UserFollowed, (e) => record(`followed ${e.followerId}->${e.followedId}`)),
    ).pipe(Layer.provideMerge(eventsLayer))
    await run(
      Effect.gen(function* () {
        const a = yield* register(alice)
        yield* register(bob)
        yield* actingAs(a.token)(follow('bob'))
        yield* actingAs(a.token)(follow('bob'))
      }).pipe(Effect.provide(listeners)),
    )
    expect(seen).toEqual(['registered alice', 'registered bob', 'followed 1->2'])
  })
})
