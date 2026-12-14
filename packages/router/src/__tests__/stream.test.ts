// @vitest-environment jsdom
import { el, Pending } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Deferred, Effect, Schema } from 'effect'
import { expect, it, vi } from 'vitest'
import { handle, loader, type Loader, notFound, redirect, router, routes, useLoader, withPageRewrite } from '../index'

it('accepts a transferred empty list but not a recovered failure or missing transfer', async () => {
  for (const fail of [false, true]) {
    const list = loader('list', Schema.Array(Schema.String), fail ? Effect.fail('offline') : Effect.succeed([]))
    const site = router({
      table: routes({ home: '/' }),
      pages: {
        home: {
          loaders: [list],
          deferred: [list],
          render: () =>
            jsx(Pending, {
              stream: true,
              fallback: 'pending',
              children: Effect.map(
                Effect.orElseSucceed(useLoader(list), () => []),
                () => el('p', {}, 'empty'),
              ),
            }),
        },
      },
      notFound: () => Effect.succeed(el('p', {}, 'missing')),
    })
    let complete: ((body: string) => boolean) | undefined
    const response = await handle(site, new Request('http://x.test/'), {
      onCompletion: (check) => {
        complete = check
      },
    })
    const body = await response.text()
    expect(response.status).toBe(200)
    expect(body).toContain('empty')
    expect(complete?.(body)).toBe(!fail)
    expect(complete?.('<p>empty</p>')).toBe(false)
  }
})

const outcome = (load: Effect.Effect<never, unknown>, onError = vi.fn()) => {
  const item = loader('article', Schema.String, load)
  const site = router({
    table: routes({ item: '/item' }),
    pages: { item: { loaders: [item], deferred: [item], render: () => boundary(item) } },
    notFound: () => Effect.succeed(el('p', {}, 'absent')),
  })
  return handle(site, new Request('http://x.test/de/item'), { base: '/de', onError })
}

it('uses settled control before committing the shell', async () => {
  const missing = await outcome(notFound())
  expect([missing.status, await missing.text()]).toEqual([
    404,
    '<template data-sleek-not-found></template><p>absent</p>',
  ])
  const moved = await outcome(redirect('/login'))
  expect([moved.status, moved.headers.get('location')]).toEqual([302, '/de/login'])
})

it('distinguishes late absence, interruption and ordinary failure without exposing diagnostics', async () => {
  for (const [result, missing, errors] of [
    [notFound(), true, 0],
    [Effect.interrupt, false, 0],
    [Effect.fail({ status: 404, message: 'private' }), false, 1],
  ] as const) {
    const release = Effect.runSync(Deferred.make<void>())
    const onError = vi.fn()
    const failure: Effect.Effect<never, unknown> = result
    const res = await outcome(Effect.andThen(Deferred.await(release), failure), onError)
    expect(res.status).toBe(200)
    Effect.runSync(Deferred.succeed(release, undefined))
    const html = await res.text()
    expect(html).not.toContain('private')
    expect(html.includes('absent')).toBe(missing)
    expect(onError).toHaveBeenCalledTimes(errors)
  }
})

const gate = Effect.runSync(Deferred.make<string>())
const shell = loader('shell', Schema.String, Effect.succeed('header'))
const feed = loader('feed', Schema.String, Deferred.await(gate))
const move = Effect.runSync(Deferred.make<void>())
const moved = loader('moved', Schema.String, Effect.andThen(Deferred.await(move), redirect('/login')))
const boundary = (l: Loader<string, string, any, any>) =>
  jsx(Pending, { stream: true, fallback: 'loading', children: Effect.map(useLoader(l), (s) => el('p', {}, s)) })
const app = router({
  table: routes({ home: '/', away: '/away' }),
  pages: {
    home: {
      render: () => jsx('main', { children: [Effect.map(useLoader(shell), (s) => el('h1', {}, s)), boundary(feed)] }),
      loaders: [shell, feed],
      deferred: [feed],
    },
    away: { render: () => boundary(moved), loaders: [moved], deferred: [moved] },
  },
  notFound: () => Effect.succeed(el('h1', {}, 'not found')),
})

it('streams a page with deferred loaders: the shell before they resolve, then their boundary and the payload', async () => {
  const target = new URL('http://x.test/')
  const res = withPageRewrite(await handle(app, new Request(target)), target, '')
  expect(res.status).toBe(200)
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  expect((await reader.read()).value).toBe('<template data-sleek-rewrite="%2F" data-sleek-base=""></template>')
  expect((await reader.read()).value?.replaceAll(/[a-f0-9-]{36}:/g, '')).toBe(
    '<main><h1>header</h1><!--sleek-p:1-->loading<!--/sleek-p:1--></main>',
  )
  await Effect.runPromise(Deferred.succeed(gate, 'articles'))
  let rest = ''
  for (let r = await reader.read(); !r.done; r = await reader.read()) rest += r.value
  expect(rest).toMatch(/^<template data-sleek-swap="[a-f0-9-]+:1"><p>articles<\/p><\/template><script>.*<\/script>/)
  // Both loaders' results ride the payload, the deferred one included.
  expect(rest).toMatch(/data-sleek-hydrate>.*header.*articles.*<\/script>$/)
})

it("a deferred loader's redirect, after the shell, sends the browser there", async () => {
  const onOutcome = vi.fn()
  const res = await handle(app, new Request('http://x.test/away'), { onOutcome })
  Effect.runSync(Deferred.succeed(move, undefined))
  expect([res.status, await res.text()]).toEqual([200, expect.stringContaining('data-sleek-to="/login"')])
  expect(onOutcome).toHaveBeenCalledOnce()
  expect(onOutcome).not.toHaveBeenCalledWith('complete')
})
