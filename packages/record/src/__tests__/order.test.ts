import { type AtomStore, makeAtomStore } from '@sleekstack/core'
import { Store } from '@sleekstack/ui'
import { Effect, Option, Schema } from 'effect'
import { describe, expect, it } from 'vitest'
import { defineRecord, stampLoad } from '../index'

const Post = defineRecord('ordered-post', { id: 'id', fields: { id: Schema.String, title: Schema.String } })
const Tag = defineRecord('ordered-tag', { id: 'id', fields: { id: Schema.String } })

const run = <A, E>(s: AtomStore, e: Effect.Effect<A, E, Store>) => Effect.runPromise(Effect.provideService(e, Store, s))
const title = (s: AtomStore, id: string) => Option.map(s.get(Post.atom(id)), (p) => p.title)

describe('Load ordering and Acknowledged writes', () => {
  it('a load that started before a write does not replace it; one that started after does', async () => {
    const s = makeAtomStore()
    const before = await Effect.runPromise(stampLoad(Effect.succeed({ posts: [{ id: '1', title: 'old' }] })))
    await run(s, Post.acknowledge({ id: '1', title: 'saved' }))
    await run(s, Post.enter(before, before.posts))
    expect(title(s, '1')).toEqual(Option.some('saved'))
    const after = await Effect.runPromise(stampLoad(Effect.succeed({ posts: [{ id: '1', title: 'newer' }] })))
    await run(s, Post.enter(after, after.posts))
    expect(title(s, '1')).toEqual(Option.some('newer'))
  })

  it('enters one loaded result once per Store, so a re-render never undoes a later delete', async () => {
    const s = makeAtomStore()
    const loaded = { posts: [{ id: '1', title: 'a' }] }
    await run(s, Post.enter(loaded, loaded.posts))
    await run(s, Post.evict('1'))
    await run(s, Post.enter(loaded, loaded.posts))
    expect(title(s, '1')).toEqual(Option.none())
    const other = makeAtomStore()
    await run(other, Post.enter(loaded, loaded.posts))
    expect(title(other, '1')).toEqual(Option.some('a'))
  })

  it('a rename retires the previous id at the same tick; a retired id stays gone for older loads', async () => {
    const s = makeAtomStore()
    const before = await Effect.runPromise(stampLoad(Effect.succeed([{ id: 'a', title: 'A' }])))
    await run(s, Post.acknowledge({ id: 'b', title: 'B' }, { previous: 'a' }))
    await run(s, Post.enter(before, before))
    expect([title(s, 'a'), title(s, 'b')]).toEqual([Option.none(), Option.some('B')])
    await run(s, Post.retire('b'))
    await run(
      s,
      Post.load(Effect.succeed([{ id: 'b', title: 'stale' }]).pipe(Effect.delay('1 millis')), (list) => list),
    )
    // That load started after the retire, so it may bring the record back.
    expect(title(s, 'b')).toEqual(Option.some('stale'))
  })

  it('evictAll empties every record of its type but those kept, and forgets their writes', async () => {
    const s = makeAtomStore()
    await run(
      s,
      Effect.all([
        Post.acknowledge({ id: '1', title: 'x' }),
        Post.push({ id: '2', title: 'y' }),
        Tag.push({ id: 't' }),
      ]),
    )
    await run(
      s,
      Post.evictAll((id) => id === '2'),
    )
    expect([title(s, '1'), title(s, '2'), s.get(Tag.atom('t'))._tag]).toEqual([Option.none(), Option.some('y'), 'Some'])
    // The write is forgotten, so an older load enters again.
    const loaded = { id: '1', title: 'loaded' }
    await run(s, Post.enter(loaded, [loaded]))
    expect(title(s, '1')).toEqual(Option.some('loaded'))
  })
})
