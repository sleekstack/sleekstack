// @vitest-environment jsdom
import { el } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect, Schema } from 'effect'
import { expect, it, vi } from 'vitest'
import { ErrorBoundary, type ErrorProps, handle, loader, router, routes, startRouter, useLoader } from '../index'

let attempts = 0
// Fails its first load, then succeeds.
const flaky = loader(
  'flaky',
  Schema.String,
  Effect.suspend(() => (++attempts === 1 ? Effect.fail(new Error('down')) : Effect.succeed('up'))),
)
const Failed = ({ error, retry }: ErrorProps) =>
  jsx('button', { onClick: retry, children: `failed: ${(error as Error).message}` })
const app = router({
  table: routes({ flaky: '/flaky' }),
  pages: {
    flaky: {
      render: () =>
        jsx(ErrorBoundary, { fallback: Failed, children: Effect.map(useLoader(flaky), (s) => el('h1', {}, s)) }),
      loaders: [flaky],
    },
  },
  notFound: () => Effect.succeed(el('h1', {}, 'not found')),
})

it('renders the fallback with a 500 and reports the error on the server', async () => {
  attempts = 0
  const onError = vi.fn()
  const res = await handle(app, new Request('http://x.test/flaky'), { onError })
  expect([res.status, await res.text()]).toEqual([500, expect.stringContaining('<button>failed: down</button>')])
  expect(onError).toHaveBeenCalledOnce()
})

it("in the browser, retry runs the page's loaders again and shows it", async () => {
  attempts = 0
  history.replaceState(null, '', '/flaky')
  const container = document.body.appendChild(document.createElement('div'))
  const onError = vi.fn()
  const nav = await startRouter(app, { container, onError })
  expect(container.textContent).toBe('failed: down')
  container.querySelector('button')!.click()
  await vi.waitFor(() => expect(container.textContent).toBe('up'))
  expect([attempts, onError.mock.calls]).toEqual([2, []])
  await nav.dispose()
})
