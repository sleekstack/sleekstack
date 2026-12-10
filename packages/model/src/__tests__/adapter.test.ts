// @vitest-environment jsdom
import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { Store } from '@sleekstack/ui'
import { Cause, Data, Deferred, Effect, Exit, FiberId, Layer, Option, type ParseResult } from 'effect'
import * as Schema from 'effect/Schema'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { defineRecord, type RecordAdapter } from '../index'

type PostWire = { readonly id: string; readonly title: string; readonly likes: string }
class NotFound extends Data.TaggedError('NotFound')<{ readonly id: string }> {}
class PostApi extends Effect.Tag('PostApi')<PostApi, RecordAdapter<PostWire, NotFound>>() {}

const Post = defineRecord('post', {
  fields: { id: Schema.String, title: Schema.String, likes: Schema.NumberFromString },
  adapter: PostApi,
})
const Note = defineRecord('note', { fields: { id: Schema.String } })

/** An adapter whose `find` waits until the test answers it: `answer(i, wire)` or `fail(i)` settles the i-th call. */
const gated = () => {
  const calls: Array<{ id: string; reply: Deferred.Deferred<PostWire, NotFound>; interrupted: boolean }> = []
  const layer = Layer.succeed(PostApi, {
    find: (id) =>
      Effect.suspend(() => {
        const call = { id, reply: Deferred.unsafeMake<PostWire, NotFound>(FiberId.none), interrupted: false }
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
    expectTypeOf<Effect.Effect.Context<ReturnType<typeof Post.find>>>().toEqualTypeOf<Store | PostApi>()
    expectTypeOf<Effect.Effect.Error<ReturnType<typeof Post.find>>>().toEqualTypeOf<NotFound | ParseResult.ParseError>()
    // @ts-expect-error a record with no adapter has no find
    void Note.find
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
    expect(Exit.isFailure(await one) && Cause.failureOption(((await one) as Exit.Failure<any, any>).cause)).toEqual(
      Option.some(new NotFound({ id: '1' })),
    )
    expect(await two).toEqual(await one)
    const three = start(s, api.layer, Post.find('1'))
    await tick()
    expect(api.calls.length).toBe(2)
    api.answer(1, post('a'))
    expect(await three).toEqual(Exit.succeed({ id: '1', title: 'a', likes: 2 }))
  })

  it('disposing the Store during a find interrupts it and writes nothing', async () => {
    const s = makeAtomStore()
    const api = gated()
    const pending = start(s, api.layer, Post.find('1'))
    await tick()
    await s.dispose()
    expect(api.calls[0]!.interrupted).toBe(true)
    expect(Exit.isInterrupted(await pending)).toBe(true)
  })
})
