import { NotFound, notFound, Redirect, redirect } from '@sleekstack/router'
import { Context, Data, Effect, Result, Schema } from 'effect'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DecodeError, NetworkError, serverClients, type ServerServiceEntry, taggedError } from '../client'
import { type DiscoveredApp, type GeneratedServiceShape, serviceLayer, start } from '../index'

class NameTaken extends Data.TaggedError('NameTaken')<{ readonly name: string }> {}

// An RPC File's methods, as the generated code serves them.
const methods = {
  rename: ({ name }: { readonly name: string }): Effect.Effect<{ readonly name: string }, NameTaken> =>
    name === 'taken' ? Effect.fail(new NameTaken({ name })) : Effect.succeed({ name }),
  count: (): Effect.Effect<number> => Effect.succeed(3),
  away: (): Effect.Effect<never, Redirect> => redirect('/done'),
  gone: (): Effect.Effect<never, NotFound> => notFound(),
}
class Profiles extends Context.Service<Profiles, GeneratedServiceShape<typeof methods>>()('Profiles') {}

const profiles: ServerServiceEntry<Profiles, GeneratedServiceShape<typeof methods>> = {
  tag: Profiles,
  methods: {
    rename: {
      input: Schema.Struct({ name: Schema.NonEmptyString }),
      success: Schema.Struct({ name: Schema.String }),
      error: taggedError(NameTaken, { name: Schema.String }),
    },
    count: { input: Schema.Void, success: Schema.Number },
    away: { input: Schema.Void, success: Schema.Void },
    gone: { input: Schema.Void, success: Schema.Void },
  },
}

const discovered: { app: DiscoveredApp } = {
  app: { controllers: [], services: [{ entry: profiles, layer: serviceLayer(Profiles, methods) }] },
}
vi.mock('../discovered', () => ({
  get default() {
    return discovered.app
  },
}))

const origin = 'http://x.test'
const server = start()
// The browser's `fetch`, answered by the server's: same origin, so it sends `Origin`.
const serve = vi.fn((url: string, init: RequestInit) =>
  server.fetch(new Request(new URL(url, origin), { ...init, headers: { ...init.headers, origin } })),
)
const stubFetch = (impl: (url: string, init: RequestInit) => Promise<Response> = serve) =>
  vi.stubGlobal('fetch', vi.fn(impl))
const viaClient = <A, E>(effect: Effect.Effect<A, E, Profiles>) =>
  Effect.runPromise(Effect.result(Effect.provide(effect, serverClients([profiles]))))

afterEach(() => {
  vi.unstubAllGlobals()
  serve.mockClear()
})

describe('serverClients', () => {
  it('a method posts its encoded input to /_sleek/fn/<Tag>.<method> and decodes the success value', async () => {
    stubFetch()
    expect(await viaClient(Effect.flatMap(Profiles, (p) => p.rename({ name: 'ada' })))).toEqual(
      Result.succeed({ name: 'ada' }),
    )
    expect(serve).toHaveBeenCalledWith(
      '/_sleek/fn/Profiles.rename',
      expect.objectContaining({ method: 'POST', body: '{"name":"ada"}' }),
    )
  })

  it('a zero-argument method posts an empty body', async () => {
    stubFetch()
    expect(await viaClient(Effect.flatMap(Profiles, (p) => p.count()))).toEqual(Result.succeed(3))
    expect(serve).toHaveBeenCalledWith('/_sleek/fn/Profiles.count', expect.objectContaining({ body: undefined }))
  })

  it('a Failure envelope decodes into the declared error class', async () => {
    stubFetch()
    const result = await viaClient(Effect.flatMap(Profiles, (p) => p.rename({ name: 'taken' })))
    expect(Result.isFailure(result) && result.failure).toBeInstanceOf(NameTaken)
    expect(result).toMatchObject({ failure: { _tag: 'NameTaken', name: 'taken' } })
  })

  it('the router’s own Redirect and NotFound cross the wire', async () => {
    stubFetch()
    expect(await viaClient(Effect.flatMap(Profiles, (p) => p.away()))).toEqual(
      Result.fail(new Redirect({ to: '/done' })),
    )
    const missing = await viaClient(Effect.flatMap(Profiles, (p) => p.gone()))
    expect(Result.isFailure(missing) && missing.failure).toBeInstanceOf(NotFound)
  })

  it('input failing its Schema is a DecodeError before any request', async () => {
    stubFetch()
    const result = await viaClient(Effect.flatMap(Profiles, (p) => p.rename({ name: '' })))
    expect(Result.isFailure(result) && result.failure).toBeInstanceOf(DecodeError)
    expect(serve).not.toHaveBeenCalled()
  })

  it.each([
    ['fetch rejects', () => Promise.reject(new TypeError('offline')), NetworkError, undefined],
    ['a status with no envelope', async () => new Response(null, { status: 500 }), NetworkError, 500],
    ['a value failing its Schema', async () => Response.json({ _tag: 'Success', value: 'x' }), DecodeError, undefined],
    ['an unknown envelope', async () => Response.json({ _tag: 'Teleport' }), DecodeError, undefined],
    ['a 200 that is not JSON', async () => new Response('<html>'), DecodeError, undefined],
  ])('%s fails with the matching error', async (_, impl, type, status) => {
    stubFetch(impl)
    const result = await viaClient(Effect.flatMap(Profiles, (p) => p.count()))
    expect(Result.isFailure(result) && result.failure).toBeInstanceOf(type)
    if (status) expect(result).toMatchObject({ failure: { status } })
  })
})
