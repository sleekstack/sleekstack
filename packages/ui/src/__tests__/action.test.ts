// @vitest-environment jsdom
import { Effect, Layer } from 'effect'
import { act } from './helpers/act'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { type ActionEvent, hydrateMount, mount, type Mounted, renderToString } from '../index'
import { jsx as rawJsx } from '../jsx-runtime'

const jsx = (type: any, props: any) => rawJsx(type, props)
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))))
const entries = (e: ActionEvent) => [...e.formData.entries()]

const formProps = (extra: Record<string, unknown>) => ({
  ...extra,
  children: [
    jsx('input', { name: 'title', value: 'hi' }),
    jsx('button', { id: 'save', name: 'intent', value: 'save' }),
  ],
})
const submit = (c: Element) => {
  const form = c.querySelector('form')!
  form.requestSubmit(c.querySelector<HTMLButtonElement>('#save')!)
}

let mounts: Array<Mounted> = []
afterEach(async () => {
  await act(async () => {
    for (const h of mounts) await h.dispose()
  })
  mounts = []
  document.body.replaceChildren()
})
const go = async (props: Record<string, unknown>, onError = vi.fn()) => {
  const container = document.createElement('div')
  document.body.append(container)
  await act(
    async () =>
      void mounts.push(await mount(jsx('form', formProps(props)), { layer: Layer.empty, container, onError })),
  )
  return { container, onError }
}

describe('form action (closure)', () => {
  const seen: Array<unknown> = []
  afterEach(() => void (seen.length = 0))
  it.each([
    ['function', (e: ActionEvent) => void seen.push(entries(e))],
    [
      'generator',
      function* (e: ActionEvent) {
        yield* Effect.void
        seen.push(entries(e))
      },
    ],
    ['Effect-returning', (e: ActionEvent) => Effect.sync(() => void seen.push(entries(e)))],
  ])('a %s action gets the form data with the submitter, after onSubmit, default prevented', async (_, action) => {
    const order: Array<string> = []
    const { container } = await go({ action, onSubmit: () => void order.push('onSubmit') })
    const prevented = vi.fn()
    container.querySelector('form')!.addEventListener('submit', (e) => prevented(e.defaultPrevented))
    ;(container.querySelector('input') as HTMLInputElement).value = 'typed'
    submit(container)
    await flush()
    expect(order).toEqual(['onSubmit'])
    expect(seen).toEqual([
      [
        ['title', 'typed'],
        ['intent', 'save'],
      ],
    ])
    expect(prevented).toHaveBeenCalledWith(true)
    expect((container.querySelector('input') as HTMLInputElement).value).toBe('typed') // no reset
  })

  it('an Effect value action runs on submit', async () => {
    const run = vi.fn()
    const { container } = await go({ action: Effect.sync(run) })
    submit(container)
    await flush()
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('a Promise result is rejected with a clear error', async () => {
    const { container, onError } = await go({ action: async () => {} })
    submit(container)
    await flush()
    expect(String(onError.mock.calls[0]?.[0])).toMatch(/action returned a Promise: return an Effect or use a generator/)
  })

  it('a second submit interrupts the first', async () => {
    const log: Array<string> = []
    let n = 0
    const action = () => {
      const i = ++n
      return Effect.onInterrupt(
        Effect.zipRight(
          Effect.sleep(i === 1 ? '1 hour' : '0 millis'),
          Effect.sync(() => void log.push(`done ${i}`)),
        ),
        () => Effect.sync(() => void log.push(`interrupted ${i}`)),
      )
    }
    const { container, onError } = await go({ action })
    submit(container)
    submit(container)
    await flush()
    expect(log).toEqual(['interrupted 1', 'done 2'])
    expect(onError).not.toHaveBeenCalled()
  })
})

describe('form action after server render (no reload)', () => {
  const html = (props: Record<string, unknown>) => renderToString(jsx('form', formProps(props)), { layer: Layer.empty })
  const parsed = async (props: Record<string, unknown>) => {
    const container = document.createElement('div')
    container.innerHTML = await html(props)
    document.body.append(container)
    // On document, so it runs after the element's and the container's (delegated) listeners.
    const prevented = vi.fn((e: Event) => e.defaultPrevented)
    document.addEventListener('submit', prevented)
    onTestFinished(() => document.removeEventListener('submit', prevented))
    return { container, prevented }
  }

  it('a hydrated form submits through its action', async () => {
    const seen: Array<unknown> = []
    const action = (e: ActionEvent) => void seen.push(entries(e))
    const { container, prevented } = await parsed({ action })
    await act(
      async () =>
        void mounts.push(await hydrateMount(jsx('form', formProps({ action })), { layer: Layer.empty, container })),
    )
    submit(container)
    await flush()
    expect(seen).toEqual([
      [
        ['title', 'hi'],
        ['intent', 'save'],
      ],
    ])
    expect(prevented).toHaveLastReturnedWith(true)
  })
})
