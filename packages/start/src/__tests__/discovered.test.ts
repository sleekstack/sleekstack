import { router, routes } from '@sleekstack/router'
import { el } from '@sleekstack/ui'
import { Context, Effect } from 'effect'
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { middleware, type Middleware, start } from '../index'

// No plugin serves the discovered app here: `start` gets its stand-in, nothing discovered, unless a test mocks it.
const DISCOVERED = '../discovered'

const pageSaying = (text: string) =>
  router({
    table: routes({ home: '/' }),
    pages: { home: { render: () => Effect.succeed(el('p', {}, text)) } },
    notFound: () => Effect.succeed(el('p', {}, 'missing')),
  })

const home = () => new Request('http://x.test/')

afterEach(() => {
  vi.doUnmock(DISCOVERED)
})

describe('the discovered app', () => {
  it('with nothing discovered, every request fails naming the plugin', async () => {
    const app = start()
    for (let i = 0; i < 2; i++)
      await expect(app.fetch(home())).rejects.toThrow(
        'Add serverServices() from @sleekstack/ui-vite to the Vite config',
      )
  })

  it('passes the routed base to discovered Middleware or its explicit replacement', async () => {
    class Label extends Context.Service<Label, string>()('Label') {}
    const typed = middleware(() => Effect.map(Label, (label) => new Response(label)), { paths: ['/'] })
    expectTypeOf(typed).toEqualTypeOf<Middleware<Label>>()
    const generated = middleware(function* () {
      return new Response(yield* Label)
    })
    expectTypeOf(generated).toEqualTypeOf<Middleware<Label>>()
    expect(
      await Effect.runPromise(
        Effect.provideService(generated(home()), Label, 'gen').pipe(
          Effect.flatMap((r) => Effect.promise(() => (r as Response).text())),
        ),
      ),
    ).toBe('gen')
    const root = middleware((request) => Effect.succeed(new Response(request.url)), { paths: ['/'] })
    vi.doMock(DISCOVERED, () => ({ default: { controllers: [], middleware: root } }))
    const options = { bases: ['/de'], rewrites: [{ source: '/', destination: '/de' }] }
    expect(await (await start(options).fetch(home())).text()).toBe('http://x.test/de')
    const explicit = middleware((_, base) => Effect.succeed(new Response(base)), { paths: ['/'] })
    expect(await (await start({ ...options, middleware: explicit }).fetch(home())).text()).toBe('/de')
    expect(await Effect.runPromise(root(home()))).toBeInstanceOf(Response)
    // A root `middleware.ts` may default-export a bare `function*`.
    vi.doMock(DISCOVERED, () => ({
      default: {
        controllers: [],
        middleware: function* (request: Request) {
          return new Response(`bare ${request.url}`)
        },
      },
    }))
    expect(await (await start(options).fetch(home())).text()).toBe('bare http://x.test/de')
  })

  it("serves the discovered router's pages; an explicit router wins", async () => {
    vi.doMock(DISCOVERED, () => ({ default: { controllers: [], router: pageSaying('discovered') } }))
    expect(await (await start().fetch(home())).text()).toContain('<p>discovered</p>')
    expect(await (await start({ router: pageSaying('explicit') }).fetch(home())).text()).toContain('<p>explicit</p>')
  })
})
