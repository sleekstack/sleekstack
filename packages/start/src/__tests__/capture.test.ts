import { Effect, Option } from 'effect'
import { expect, it, vi } from 'vitest'
import { type PageStore, sharedPage } from '../pageCache'

const fixture = () => {
  const saved = vi.fn()
  let copy: string | undefined
  const store: PageStore = {
    get: () => Effect.succeed(Option.fromNullishOr(copy)),
    set: (_, value) =>
      Effect.sync(() => {
        saved(value)
        copy = value
      }),
  }
  const cancel = vi.fn()
  let out!: ReadableStreamDefaultController<Uint8Array>
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      out = controller
    },
    cancel,
  })
  const render = vi.fn(() => ({
    response: new Response(source, { headers: { 'x-sleek-head': 'original' } }),
    streamed: true,
    complete: (body: string) => body.endsWith('end'),
    finish: vi.fn(),
  }))
  const get = (prepared?: (result: boolean | string) => void) =>
    Effect.runPromise(
      sharedPage(store, new URL('https://x.test'), { path: '/', locale: 'en' }, 60, 0, Effect.sync(render), prepared),
    )
  return { get, out, saved, render, source, cancel }
}

it('forwards split UTF-8 bytes unchanged and stores only after the final read', async () => {
  const f = fixture()
  const reader = (await f.get()).body!.getReader()
  const bytes = new TextEncoder().encode('éend')
  f.out.enqueue(bytes.slice(0, 1))
  expect((await reader.read()).value).toEqual(bytes.slice(0, 1))
  f.out.enqueue(bytes.slice(1))
  f.out.close()
  expect((await reader.read()).value).toEqual(bytes.slice(1))
  expect(f.saved).not.toHaveBeenCalled()
  expect((await reader.read()).done).toBe(true)
  expect(f.source.locked).toBe(false)
  const warm = await f.get()
  expect(warm.headers.get('x-sleek-head')).toBe('original')
  expect(await warm.text()).toBe('éend')
  expect(f.render).toHaveBeenCalledOnce()
})

it.each(['private', 'no-store', 'cookie', 'truncated'])(
  'rejects late %s for live and prepared streams',
  async (mode) => {
    for (const prepared of [undefined, vi.fn()]) {
      const f = fixture()
      const pending = f.get(prepared)
      await vi.waitFor(() => expect(f.render).toHaveBeenCalledOnce())
      const { headers } = f.render.mock.results[0]!.value.response
      if (mode === 'cookie') headers.set('set-cookie', 'sid=secret')
      else if (mode !== 'truncated') headers.set('cache-control', mode)
      f.out.enqueue(new TextEncoder().encode(mode === 'truncated' ? 'shell' : 'end'))
      f.out.close()
      await (await pending).text()
      expect(f.saved).not.toHaveBeenCalled()
      if (prepared) expect(prepared).toHaveBeenCalledWith(mode === 'cookie' ? 'cookie' : 'incomplete')
    }
  },
)

it.each([true, false])('exposes the next revision only on a successful commit (%s)', async (stored) => {
  const revision = {
    variant: JSON.stringify(['page:1', 'https://x.test', 'en', '/', '']),
    pathTag: 'page:/',
    global: 1,
    path: 2,
    sequence: 3,
  }
  const store: PageStore = {
    pageVersions: {
      read: () => Effect.succeed({ revision, copy: Option.none() }),
      commit: () => Effect.succeed(stored),
    },
    get: () => Effect.die('unexpected get'),
    set: () => Effect.die('unexpected set'),
  }
  const prepared = vi.fn()
  const render = Effect.succeed({
    response: new Response('end'),
    streamed: false,
    complete: () => true,
    finish: vi.fn(),
  })
  await Effect.runPromise(
    sharedPage(store, new URL('https://x.test'), { path: '/', locale: 'en' }, 60, 0, render, prepared),
  )
  expect(prepared).toHaveBeenCalledExactlyOnceWith(stored, stored ? { ...revision, sequence: 4 } : undefined)
})

it.each(['cancel', 'error', 'missing'])('drops staged bytes on %s', async (mode) => {
  const f = fixture()
  const reader = (await f.get()).body!.getReader()
  f.out.enqueue(new TextEncoder().encode(mode === 'missing' ? 'shell' : 'end'))
  await reader.read()
  const pending = reader.read()
  if (mode === 'cancel') {
    await reader.cancel('left')
    expect(f.cancel).toHaveBeenCalledWith('left')
  } else if (mode === 'error') f.out.error(new Error('broken'))
  else f.out.close()
  if (mode === 'error') await expect(pending).rejects.toThrow('broken')
  else expect((await pending).done).toBe(true)
  expect(f.source.locked).toBe(false)
  expect(f.saved).not.toHaveBeenCalled()
})
