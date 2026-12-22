import { Effect } from 'effect'
import type { JSX } from './jsx-runtime.js'
import { fragment } from './node.js'
import { RenderScope } from './reactive.js'

/** `Script` props: a third-party script's URL, and the attributes its `<script>` gets (`integrity`, `crossorigin`, ...). */
export interface ScriptProps {
  readonly src: string
  readonly [attribute: string]: string
}

const added = new Set<string>()

/**
 * A third-party script, loaded after the page: in the browser once the window has loaded, never by a server render,
 * and once per `src` however often it renders. It renders nothing, so a page's markup and hydration never wait on it.
 */
export const Script = ({ src, ...attrs }: ScriptProps): JSX.Element =>
  Effect.map(RenderScope, (scope) => {
    // A server render has no run scope.
    if (scope && !added.has(src)) {
      added.add(src)
      const add = () => {
        // A script added by code runs as soon as it loads, never blocking the page (async).
        const script = document.createElement('script')
        for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value)
        script.src = src
        document.body.append(script)
      }
      if (document.readyState === 'complete') add()
      else window.addEventListener('load', add, { once: true })
    }
    return fragment()
  })
