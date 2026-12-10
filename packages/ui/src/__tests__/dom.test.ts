// @vitest-environment jsdom
import { Deferred, Effect, Layer } from 'effect'
import { act } from './helpers/act'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { el, mount, type Mounted } from '../index'
import { app, UserCard, UserNotFound, UserRepo, UserRepoTest } from './fixtures/user-card'

const card = (name: string) => `<div class="card"><h2>${name}</h2><span class="avatar">${name}</span></div>`

let handles: Array<Mounted> = []
const track = (m: Mounted) => (handles.push(m), m)

afterEach(async () => {
  await act(async () => {
    for (const h of handles) await h.dispose()
  })
  handles = []
})

const repoLayer = (name: string) => Layer.succeed(UserRepo, { get: () => Effect.succeed({ name }) })

describe('mount', () => {
  it('mounts UserCard with the expected DOM, and the caught fallback', async () => {
    const container = document.createElement('div')
    await act(async () => void track(await mount(app('1'), { layer: UserRepoTest, container })))
    expect(container.innerHTML).toBe(card('Ada'))
    await act(async () => void track(await mount(app('2'), { layer: UserRepoTest, container })))
    expect(container.innerHTML).toBe('<p>Not found</p>')
  })

  it('re-mount replaces content; disposing the obsolete handle is a no-op', async () => {
    const container = document.createElement('div')
    const errors = vi.spyOn(console, 'error')
    let a!: Mounted
    let b!: Mounted
    await act(async () => void (a = await mount(app('1'), { layer: repoLayer('A'), container })))
    await act(async () => void (b = track(await mount(app('1'), { layer: repoLayer('B'), container }))))
    expect(container.innerHTML).toBe(card('B'))
    await act(() => a.dispose())
    expect(container.innerHTML).toBe(card('B'))
    await act(() => b.dispose())
    expect(container.innerHTML).toBe('')
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  })

  it('a superseded in-flight mount writes nothing and its handle disposes as a no-op', async () => {
    const container = document.createElement('div')
    const gate = Effect.runSync(Deferred.make<void>())
    const slow = Layer.effect(
      UserRepo,
      Effect.as(Deferred.await(gate), { get: () => Effect.succeed({ name: 'Slow' }) }),
    )
    const first = mount(app('1'), { layer: slow, container })
    await act(async () => void track(await mount(app('1'), { layer: repoLayer('B'), container })))
    let late!: Mounted
    await act(async () => {
      Effect.runSync(Deferred.succeed(gate, undefined))
      late = await first
    })
    expect(container.innerHTML).toBe(card('B'))
    await act(() => late.dispose())
    expect(container.innerHTML).toBe(card('B'))
  })

  it('a DOM error renders as nothing and reaches onError', async () => {
    const container = document.createElement('div')
    const onError = vi.fn()
    const tree = Effect.succeed(el('div', {}, el('bad tag'), 'ok'))
    await act(async () => void track(await mount(tree, { layer: Layer.empty, container, onError })))
    expect(container.innerHTML).toBe('<div>ok</div>')
    expect(onError).toHaveBeenCalledOnce()
  })

  it('a rejecting re-mount still clears the previous mount', async () => {
    const container = document.createElement('div')
    await act(async () => void (await mount(app('1'), { layer: UserRepoTest, container })))
    let err: unknown
    await act(
      async () => void (err = await mount(UserCard({ id: '2' }), { layer: UserRepoTest, container }).catch((e) => e)),
    )
    expect(err).toBeInstanceOf(UserNotFound)
    expect(container.innerHTML).toBe('')
  })

  it.each([
    ['onerror', 'alert(1)'],
    ['srcdoc', '<script></script>'],
    ['href', ' JavaScript:alert(1)'],
  ])('rejects the unsafe attribute %s as a render error', async (name, value) => {
    const container = document.createElement('div')
    const onError = vi.fn()
    const tree = Effect.succeed(el('div', {}, el('a', { [name]: value }), 'ok'))
    await act(async () => void track(await mount(tree, { layer: Layer.empty, container, onError })))
    expect(container.innerHTML).toBe('<div>ok</div>')
    expect(onError).toHaveBeenCalledOnce()
  })

  it('an uncaught UserNotFound rejects with the original instance', async () => {
    const container = document.createElement('div')
    const err = await mount(UserCard({ id: '2' }), { layer: UserRepoTest, container }).catch((e) => e)
    expect(err).toBeInstanceOf(UserNotFound)
  })
})
