// @vitest-environment jsdom
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { Store } from '@sleekstack/ui'
import { Cause, Context, Data, Deferred, Effect, Exit, Layer, Option } from 'effect'
import * as Schema from 'effect/Schema'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { defineRecord } from '../index'

type PostWire = { readonly id: string; readonly title: string; readonly likes: string }
class NotFound extends Data.TaggedError('NotFound')<{ readonly id: string }> {}
class PostApi extends Context.Service<PostApi, { readonly find: (id: string) => Effect.Effect<PostWire, NotFound> }>()(
  'PostApi',
) {}

const Post = defineRecord('post', {
  id: 'id',
  fields: { id: Schema.String, title: Schema.String, likes: Schema.FiniteFromString },
}).withAdapter(PostApi)
const Note = defineRecord('note', { id: 'id', fields: { id: Schema.String } })

/** An adapter whose `find` waits until the test answers it: `answer(i, wire)` or `fail(i)` settles the i-th call. */
const gated = () => {
  const calls: Array<{ id: string; reply: Deferred.Deferred<PostWire, NotFound>; interrupted: boolean }> = []
  const layer = Layer.succeed(PostApi, {
    find: (id) =>
      Effect.suspend(() => {
        const call = { id, reply: Deferred.makeUnsafe<PostWire, NotFound>(), interrupted: false }
        calls.push(call)
        return Effect.onInterrupt(Deferred.await(call.reply), () =>
          // Asynchronous cleanup: `dispose` must wait for it.
          Effect.delay(
            Effect.sync(() => void (call.interrupted = true)),
            '10 millis',
          ),
        )
      }),
  })
  const answer = (i: number, wire: PostWire) => Effect.runSync(Deferred.succeed(calls[i]!.reply, wire))
  const fail = (i: number) => Effect.runSync(Deferred.fail(calls[i]!.reply, new NotFound({ id: calls[i]!.id })))
  return { calls, layer, answer, fail }
}

const start = <A, E>(s: AtomStore, layer: Layer.Layer<PostApi>, e: Effect.Effect<A, E, Store | PostApi>) =>
  Effect.runPromiseExit(e.pipe(Effect.provide(layer), Effect.provideService(Store, s)))
const tick = () => new Promise((r) => setTimeout(r, 0))
const post = (title: string): PostWire => ({ id: '1', title, likes: '2' })

describe('find through the adapter', () => {
  it('a missing adapter Layer is in R', () => {
    expectTypeOf<Effect.Services<ReturnType<typeof Post.find>>>().toEqualTypeOf<PostApi>()
    expectTypeOf<Effect.Error<ReturnType<typeof Post.find>>>().toEqualTypeOf<NotFound | Schema.SchemaError>()
    // @ts-expect-error a record with no adapter has no find
    void Note.find
  })

  it('without a Store (server code) reads straight from the adapter and keeps no Record', async () => {
    const layer = Layer.succeed(PostApi, { find: (id) => Effect.succeed({ id, title: 'server', likes: '1' }) })
    expect(await Effect.runPromise(Post.find('1').pipe(Effect.provide(layer)))).toEqual({
      id: '1',
      title: 'server',
      likes: 1,
    })
  })

  it('one record over two adapter Layers with different envelopes', async () => {
    // Two fake servers: each Layer removes its own envelope.
    const rest = (id: string) => ({ data: { id, title: 'rest', likes: '3' } })
    const graphql = (id: string) => ({ post: { node: { id, title: 'graphql', likes: '4' } } })
    const restLayer = Layer.succeed(PostApi, {
      find: (id) => Effect.succeed(rest(id).data),
    })
    const graphqlLayer = Layer.succeed(PostApi, {
      find: (id) => Effect.succeed(graphql(id).post.node),
    })
    const a = makeAtomStore()
    const b = makeAtomStore()
    expect(await start(a, restLayer, Post.find('1'))).toEqual(Exit.succeed({ id: '1', title: 'rest', likes: 3 }))
    expect(await start(b, graphqlLayer, Post.find('1'))).toEqual(Exit.succeed({ id: '1', title: 'graphql', likes: 4 }))
    expect(a.get(Post.atom('1'))).toEqual(Option.some({ id: '1', title: 'rest', likes: 3 }))
    expect(b.get(Post.atom('1'))).toEqual(Option.some({ id: '1', title: 'graphql', likes: 4 }))
  })

  it('concurrent finds of one id make one adapter call; a failed call is not reused', async () => {
    const s = makeAtomStore()
    const api = gated()
    const one = start(s, api.layer, Post.find('1'))
    const two = start(s, api.layer, Post.find('1'))
    await tick()
    expect(api.calls.length).toBe(1)
    api.fail(0)
    expect(Exit.isFailure(await one) && Cause.findErrorOption(((await one) as Exit.Failure<any, any>).cause)).toEqual(
      Option.some(new NotFound({ id: '1' })),
    )
    expect(await two).toEqual(await one)
    const three = start(s, api.layer, Post.find('1'))
    await tick()
    expect(api.calls.length).toBe(2)
    api.answer(1, post('a'))
    expect(await three).toEqual(Exit.succeed({ id: '1', title: 'a', likes: 2 }))
  })

  it('a pushed save supersedes all waiters without emitting the late record', async () => {
    const s = makeAtomStore()
    const api = gated()
    const one = start(s, api.layer, Post.find('1'))
    const two = start(s, api.layer, Post.find('1'))
    await tick()
    const saved = { id: '1', title: 'saved', likes: 2 }
    expect(await start(s, api.layer, Post.push(post('saved')))).toEqual(Exit.succeed(saved))
    let notifications = 0
    const unsubscribe = s.subscribe(Post.atom('1'), () => {
      notifications++
    })
    api.answer(0, post('old'))
    expect(Exit.hasInterrupts(await one)).toBe(true)
    expect(Exit.hasInterrupts(await two)).toBe(true)
    expect(notifications).toBe(0)
    expect(s.get(Post.atom('1'))).toEqual(Option.some(saved))
    unsubscribe()
  })

  it('a rename cannot revive the evicted id', async () => {
    const s = makeAtomStore()
    const api = gated()
    await start(s, api.layer, Post.push(post('old')))
    const pending = start(s, api.layer, Post.find('1'))
    await tick()
    await start(s, api.layer, Post.push({ ...post('saved'), id: '2' }))
    await start(s, api.layer, Post.evict('1'))
    api.answer(0, post('old'))
    expect(Exit.hasInterrupts(await pending)).toBe(true)
    expect(s.get(Post.atom('1'))).toEqual(Option.none())
    expect(s.get(Post.atom('2'))).toEqual(Option.some({ id: '2', title: 'saved', likes: 2 }))
  })

  it('evicting an empty slot allows a fresh find that survives old request cleanup', async () => {
    const s = makeAtomStore()
    const api = gated()
    const old = start(s, api.layer, Post.find('1'))
    await tick()
    await start(s, api.layer, Post.evict('1'))
    const fresh = start(s, api.layer, Post.find('1'))
    await tick()
    expect(api.calls).toHaveLength(2)
    api.answer(0, post('old'))
    expect(Exit.hasInterrupts(await old)).toBe(true)
    expect(s.get(Post.atom('1'))).toEqual(Option.none())
    const shared = start(s, api.layer, Post.find('1'))
    await tick()
    expect(api.calls).toHaveLength(2)
    api.answer(1, post('fresh'))
    expect(await fresh).toEqual(Exit.succeed({ id: '1', title: 'fresh', likes: 2 }))
    expect(await shared).toEqual(await fresh)
  })

  it('a fresh find after push can finish first without superseding another Store', async () => {
    const a = makeAtomStore()
    const b = makeAtomStore()
    const api = gated()
    const old = start(a, api.layer, Post.find('1'))
    await tick()
    const other = start(b, api.layer, Post.find('1'))
    await tick()
    await start(a, api.layer, Post.push(post('saved')))
    const fresh = start(a, api.layer, Post.find('1'))
    await tick()
    expect(api.calls).toHaveLength(3)
    api.answer(2, post('fresh'))
    expect(await fresh).toEqual(Exit.succeed({ id: '1', title: 'fresh', likes: 2 }))
    api.answer(0, post('old'))
    api.answer(1, post('other'))
    expect(Exit.hasInterrupts(await old)).toBe(true)
    expect(await other).toEqual(Exit.succeed({ id: '1', title: 'other', likes: 2 }))
    expect(a.get(Post.atom('1'))).toEqual(Option.some({ id: '1', title: 'fresh', likes: 2 }))
  })

  it('preserves adapter and Schema failures even after eviction', async () => {
    const s = makeAtomStore()
    const api = gated()
    const missing = start(s, api.layer, Post.find('1'))
    await tick()
    await start(s, api.layer, Post.evict('1'))
    api.fail(0)
    const first = await missing
    expect(Exit.isFailure(first) && Cause.findErrorOption(first.cause)).toEqual(Option.some(new NotFound({ id: '1' })))

    const invalid = start(s, api.layer, Post.find('1'))
    await tick()
    await start(s, api.layer, Post.evict('1'))
    api.answer(1, { ...post('invalid'), likes: 'bad' })
    const second = await invalid
    expect(Exit.isFailure(second) && Cause.findErrorOption(second.cause)).toEqual(
      Option.some(expect.any(Schema.SchemaError)),
    )
    expect(s.get(Post.atom('1'))).toEqual(Option.none())
  })

  it('interrupts a different decoded id without writing either slot', async () => {
    const s = makeAtomStore()
    const api = gated()
    await start(s, api.layer, Post.push(post('saved')))
    const pending = start(s, api.layer, Post.find('2'))
    await tick()
    api.answer(0, post('wrong'))
    expect(Exit.hasInterrupts(await pending)).toBe(true)
    expect(s.get(Post.atom('2'))).toEqual(Option.none())
    expect(s.get(Post.atom('1'))).toEqual(Option.some({ id: '1', title: 'saved', likes: 2 }))
  })

  it('disposing the Store during a find interrupts it and writes nothing', async () => {
    const s = makeAtomStore()
    const api = gated()
    const pending = start(s, api.layer, Post.find('1'))
    await tick()
    await s.dispose()
    expect(api.calls[0]!.interrupted).toBe(true)
    expect(Exit.hasInterrupts(await pending)).toBe(true)
  })
})
