import { el, Pending } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Deferred, Effect, Schema } from 'effect'
import { expect, it, vi } from 'vitest'
import { handle, loader, notFound, redirect, router, routes, useLoader } from '../index'

const visit = async (result: Effect.Effect<string, unknown>, late: boolean) => {
  const gate = Effect.runSync(Deferred.make<void>())
  const list = loader('feed', Schema.String, late ? Effect.andThen(Deferred.await(gate), result) : result)
  const site = router({
    table: routes({ home: '/' }),
    pages: {
      home: {
        loaders: [list],
        deferred: [list],
        render: () =>
          jsx(Pending, {
            stream: true,
            fallback: 'waiting',
            children: Effect.map(
              useLoader(list).pipe(
                Effect.catchIf(
                  (e) => e === 'offline',
                  () => Effect.succeed('recovered'),
                ),
              ),
              (text) => el('p', {}, text),
            ),
          }),
      },
    },
    notFound: () => Effect.succeed(el('p', {}, 'absent')),
  })
  const onOutcome = vi.fn()
  let check = (_body: string) => false
  const response = await handle(site, new Request('https://x.test/'), {
    onOutcome,
    onCompletion: (fn) => {
      check = fn
    },
  })
  expect(response).toBeInstanceOf(Response)
  if (late) expect(onOutcome).not.toHaveBeenCalled()
  return async () => {
    Effect.runSync(Deferred.succeed(gate, undefined))
    const body = await response.text()
    expect(check('')).toBe(false)
    return [response.status, body, onOutcome.mock.calls, check(body)]
  }
}

it('keeps simultaneous outcomes separate even when a component recovers', async () => {
  const good = await visit(Effect.succeed('River'), true)
  const bad = await visit(Effect.fail('offline'), true)
  expect(await bad()).toEqual([200, expect.stringContaining('recovered'), [['failed']], false])
  expect(await good()).toEqual([200, expect.stringContaining('River'), [['complete']], true])
})

it.each([true, false])('excludes missing and redirect (late: %s)', async (late) => {
  expect(await (await visit(notFound(), late))()).toEqual([
    late ? 200 : 404,
    expect.stringContaining('absent'),
    [['missing']],
    false,
  ])
  expect(await (await visit(redirect('/login'), late))()).toEqual([
    late ? 200 : 302,
    late ? expect.stringContaining('data-sleek-to') : '',
    [['redirect']],
    false,
  ])
})

it('does not report completion for an unread required Loader', async () => {
  const list = loader('feed', Schema.String, Effect.succeed('River'))
  const site = router({
    table: routes({ home: '/' }),
    pages: { home: { loaders: [list], deferred: [list], render: () => Effect.succeed(el('p', {}, 'empty')) } },
    notFound: () => Effect.succeed(el('p', {}, 'absent')),
  })
  const onOutcome = vi.fn()
  const response = await handle(site, new Request('https://x.test/'), { onOutcome })
  await response.text()
  expect(onOutcome.mock.calls).toEqual([['failed']])
})

it('excludes an interrupted boundary', async () => {
  expect(await (await visit(Effect.interrupt, true))()).toEqual([
    200,
    expect.stringContaining('waiting'),
    [['interrupted']],
    false,
  ])
})
