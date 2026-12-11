// @vitest-environment jsdom
import { makeAtomStore } from '@sleekstack/core'
import { Effect, Layer } from 'effect'
import { afterEach, describe, expect, it } from 'vitest'
import { fragment, mount, renderToString, Script } from '../index'
import { jsx } from '../jsx-runtime'

afterEach(() => document.body.replaceChildren())

const scripts = () => [...document.querySelectorAll('script')].map((s) => s.outerHTML)

describe('Script', () => {
  it('a server render writes nothing and adds nothing', async () => {
    expect(await renderToString(jsx(Script, { src: '/a.js' }), { layer: Layer.empty })).toBe('')
    expect(scripts()).toEqual([])
  })

  it('in the browser, adds the script once the window has loaded, once per src', async () => {
    const container = document.body.appendChild(document.createElement('div'))
    // jsdom's document has loaded already: the script is added at once.
    expect(document.readyState).toBe('complete')
    const app = Effect.map(
      Effect.all([jsx(Script, { src: '/b.js', integrity: 'sha384-x' }), jsx(Script, { src: '/b.js' })]),
      (nodes) => fragment(...nodes),
    )
    const h = await mount(app, { layer: Layer.empty, container, store: makeAtomStore(), onError: () => {} })
    expect(scripts()).toEqual(['<script integrity="sha384-x" src="/b.js"></script>'])
    expect(container.innerHTML).toBe('')
    await h.dispose()
  })
})
