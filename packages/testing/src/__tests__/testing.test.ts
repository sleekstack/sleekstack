import { el, renderToString, useEffect, useLocal } from '@sleekstack/ui'
import { Context, Effect, Layer } from 'effect'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { describe, expect, it } from 'vitest'
import { flush, FlushTimeout, render } from '../index'

class Repo extends Context.Service<
  Repo,
  {
    readonly name: () => Effect.Effect<string>
    readonly save: (name: string) => Effect.Effect<void>
    readonly toString: () => string
  }
>()('Repo') {}

const Name = Effect.flatMap(Repo, (repo) => Effect.map(repo.name(), (name) => el('h1', {}, name)))

describe('render', () => {
  it('renders with a Layer into an attached container; dispose empties and detaches it', async () => {
    const { container, dispose } = await render(Name, {
      layer: Layer.succeed(Repo, { name: () => Effect.succeed('Ada'), save: () => Effect.void }),
    })
    expect(container.innerHTML).toBe('<h1>Ada</h1>')
    expect(document.body.contains(container)).toBe(true)
    await dispose()
    expect(container.innerHTML).toBe('')
    expect(document.body.contains(container)).toBe(false)
  })

  let leftOver: HTMLElement | undefined
  it('leaves a render undisposed', async () => {
    leftOver = (await render(Effect.succeed(el('p', {}, 'left')), { layer: Layer.empty })).container
  })
  it('auto-disposes after each test through the single afterEach hook', () => {
    expect(leftOver?.innerHTML).toBe('')
    expect(document.body.contains(leftOver!)).toBe(false)
  })

  it('hydrates server HTML, keeping the server nodes', async () => {
    const app = Effect.succeed(el('section', {}, el('b', {}, 'hi')))
    const html = await renderToString(app, { layer: Layer.empty })
    const { container } = await render(app, { layer: Layer.empty, hydrate: html })
    const bold = container.querySelector('b')
    expect(bold?.textContent).toBe('hi')
    expect(container.innerHTML).toBe(html)
  })
})

describe('flush', () => {
  const after = (ms: number, f: () => void) => Effect.andThen(Effect.sleep(ms), Effect.sync(f))

  it('settles re-runs that post-commit effects schedule across macrotasks', async () => {
    const Counter = () =>
      Effect.flatMap(useLocal(0), ([n, set]) =>
        Effect.as(
          useEffect(() => (n < 3 ? after(0, () => set(n + 1)) : undefined), [n]),
          el('i', {}, String(n)),
        ),
      )
    const { container } = await render(jsx(Counter, {}), { layer: Layer.empty })
    expect(container.textContent).not.toBe('3')
    await flush()
    expect(container.textContent).toBe('3')
  })

  it('awaits a long Effect.sleep in an effect', async () => {
    const Slow = () =>
      Effect.flatMap(useLocal('before'), ([text, set]) =>
        Effect.as(
          useEffect(() => after(300, () => set('after')), []),
          el('p', {}, text),
        ),
      )
    const { container } = await render(jsx(Slow, {}), { layer: Layer.empty })
    await flush()
    expect(container.textContent).toBe('after')
  })

  it('fails with FlushTimeout when mutation-free work never ends', async () => {
    const Endless = () =>
      Effect.as(
        useEffect(() => Effect.never, []),
        el('p', {}, 'idle'),
      )
    const { dispose } = await render(jsx(Endless, {}), { layer: Layer.empty })
    await expect(flush({ maxRounds: 5 })).rejects.toEqual(new FlushTimeout({ rounds: 5 }))
    await dispose()
  })
})
