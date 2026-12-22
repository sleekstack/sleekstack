import { type ComponentResult, fragment, type Node } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Context, Effect, Option } from 'effect'
import { match, Route } from './index.js'
import type { Page } from './resolve.js'

export const slotKey = (name: string, owner?: string) => (owner === undefined ? name : JSON.stringify([owner, name]))

/** An intercepted navigation overrides one layout's Slot. Manual intercepts use the name alone. */
export const Slots = Context.Reference<Readonly<Record<string, Effect.Effect<Node, any, any>>>>(
  '@sleekstack/router/Slots',
  {
    defaultValue: () => ({}),
  },
)

/**
 * A layout's `@name` Slot: an intercept, the first candidate matching the routed pathname, or the optional default.
 * Candidate parameters apply only inside its Component. The Page still owns data and Metadata.
 * The routes module passes one per slot folder as the layout's `name` prop.
 */
export const Slot = (props: {
  readonly name: string
  readonly owner?: string
  readonly candidates?: ReadonlyArray<{ readonly path: string; readonly component: (props: {}) => ComponentResult }>
  readonly fallback?: (props: {}) => ComponentResult
}): Effect.Effect<Node, any, any> =>
  Effect.gen(function* () {
    const slots = yield* Slots
    const key = slotKey(props.name, props.owner)
    if (Object.hasOwn(slots, key)) return yield* slots[key]!
    if (props.owner && Object.hasOwn(slots, props.name)) return yield* slots[props.name]!
    if (props.candidates?.length) {
      const { pathname, search } = yield* Route
      for (const { path, component } of props.candidates) {
        const candidate = match({ [path]: path }, pathname, search)
        if (Option.isSome(candidate)) return yield* Effect.provideService(jsx(component, {}), Route, candidate.value)
      }
    }
    return props.fallback ? yield* jsx(props.fallback, {}) : fragment()
  })

/**
 * An intercepting route (`(.)x` in a slot folder): a navigation in the browser to `path`, from a page whose route name
 * is `under` or below it, keeps that page and shows `page` in its `slot`. A request for `path` (a reload, a shared
 * link) renders the route's own page.
 */
export interface Intercept {
  readonly path: string
  readonly under: string
  /** App-relative layout file. Omit for a manual intercept scoped by `under` alone. */
  readonly owner?: string
  readonly slot: string
  readonly page: Page
}
