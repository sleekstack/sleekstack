import { Clock, Context, Effect, Layer } from 'effect'
import { TestClock } from 'effect/testing'
import { expect, it } from 'vitest'
import { testRunner } from '../index'

class Counter extends Context.Service<Counter, { n: number }>()('Counter') {}

it('builds the layer afresh for every run, with the test clock standing still', async () => {
  const run = testRunner(Layer.sync(Counter, () => ({ n: 0 })))
  const bump = Effect.map(Counter, (c) => ++c.n)
  expect([await run(Effect.andThen(bump, bump)), await run(bump)]).toEqual([2, 1])
  expect(
    await run(function* () {
      const before = yield* Clock.currentTimeMillis
      yield* TestClock.adjust('1 minute')
      return [before, yield* Clock.currentTimeMillis]
    }),
  ).toEqual([0, 60_000])
  // A Tag is an Effect too, run as one.
  expect(await run(Counter)).toEqual({ n: 0 })
  await expect(run(Effect.fail('boom'))).rejects.toThrow('boom')
})
