// @vitest-environment jsdom
import { el, Pending } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Deferred, Effect, Schema } from 'effect'
import { expect, it } from 'vitest'
import { handle, loader, type Loader, redirect, router, routes, useLoader, withPageRewrite } from '../index'

const gate = Effect.runSync(Deferred.make<string>())
const shell = loader('shell', Schema.String, Effect.succeed('header'))
const feed = loader('feed', Schema.String, Deferred.await(gate))
const moved = loader('moved', Schema.String, redirect('/login'))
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
  expect((await reader.read()).value).toBe('<main><h1>header</h1><!--sleek-p:1-->loading<!--/sleek-p:1--></main>')
  await Effect.runPromise(Deferred.succeed(gate, 'articles'))
  let rest = ''
  for (let r = await reader.read(); !r.done; r = await reader.read()) rest += r.value
  expect(rest).toMatch(/^<template data-sleek-swap="1"><p>articles<\/p><\/template><script>.*<\/script>/)
  // Both loaders' results ride the payload, the deferred one included.
  expect(rest).toMatch(/data-sleek-hydrate>.*header.*articles.*<\/script>$/)
})

it("a deferred loader's redirect, after the shell, sends the browser there", async () => {
  const res = await handle(app, new Request('http://x.test/away'))
  expect([res.status, await res.text()]).toEqual([200, expect.stringContaining('data-sleek-to="/login"')])
})
