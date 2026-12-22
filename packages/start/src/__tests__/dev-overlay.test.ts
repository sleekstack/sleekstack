import { loader, notFound, redirect, router, routes, useLoader } from '@sleekstack/router'
import { el, Pending } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Deferred, Effect, Schema } from 'effect'
import { afterEach, expect, it, vi } from 'vitest'
import { start } from '../index'

vi.mock('../discovered', () => ({ default: { controllers: [] } }))
const key = Symbol.for('@sleekstack/start/devErrorPage')
const hooks = globalThis as Record<symbol, unknown>
afterEach(() => {
  delete hooks[key]
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

const held = async (result: Effect.Effect<never, unknown>) => {
  const gate = Effect.runSync(Deferred.make<void>())
  const item = loader('item', Schema.String, Effect.andThen(Deferred.await(gate), result))
  const site = router({
    table: routes({ home: '/' }),
    pages: {
      home: {
        loaders: [item],
        deferred: [item],
        render: () =>
          jsx(Pending, {
            stream: true,
            fallback: 'loading',
            children: Effect.map(useLoader(item), (s) => el('p', {}, s)),
          }),
      },
    },
    notFound: () => Effect.succeed(el('p', {}, 'missing')),
  })
  const app = start({ router: site })
  const response = await app.fetch(new Request('http://test/'))
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  expect((await reader.read()).value).toContain('loading')
  const release = () => Effect.runSync(Deferred.succeed(gate, undefined))
  const finish = async () => {
    release()
    let body = ''
    for (let r = await reader.read(); !r.done; r = await reader.read()) body += r.value
    return body
  }
  return { reader, release, finish }
}

it('ignores a stale dev hook in production', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const late = vi.fn(() => 'late secret')
  hooks[key] = Object.assign(vi.fn(), { late })
  expect(await (await held(Effect.die(new Error('boom')))).finish()).not.toContain('late secret')
  expect(late).not.toHaveBeenCalled()
})

it('flushes only the live unexpected cause after the shell and skips cancellation and control', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const defect = Effect.die(new Error('late secret'))
  expect(await (await held(defect)).finish()).not.toContain('late secret')
  const late = vi.fn((error: Error) => `<template>${error.message}</template>`)
  hooks[key] = Object.assign(vi.fn(), { late })
  for (const result of [notFound(), redirect('/login'), Effect.interrupt]) {
    expect(await (await held(result)).finish()).not.toContain('late secret')
  }
  const cancelled = await held(defect)
  await cancelled.reader.cancel()
  cancelled.release()
  const live = await held(defect)
  expect(late).not.toHaveBeenCalled()
  expect(await live.finish()).toMatch(/<template>late secret<\/template>$/)
  expect(late).toHaveBeenCalledOnce()
})
