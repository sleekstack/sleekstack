import { type ComponentResult, fragment, type Node } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Context, Effect } from 'effect'
import type { Page } from './resolve'

/** What fills each named slot of the page shown: the router sets it for an intercepted navigation. */
export class Slots extends Context.Reference<Slots>()('@sleekstack/router/Slots', {
  defaultValue: (): Readonly<Record<string, Effect.Effect<Node, any, any>>> => ({}),
}) {}

/**
 * A layout's `@name` slot: what the router put in it, else `fallback` (the slot's `default` file), else nothing.
 * The routes module passes one per slot folder as the layout's `name` prop.
 */
export const Slot = (props: {
  readonly name: string
  readonly fallback?: (props: {}) => ComponentResult
}): Effect.Effect<Node, any, any> =>
  Effect.flatMap(
    Slots,
    (slots) => slots[props.name] ?? (props.fallback ? jsx(props.fallback, {}) : Effect.succeed<Node>(fragment())),
  )

/**
 * An intercepting route (`(.)x` in a slot folder): a navigation in the browser to `path`, from a page whose route name
 * is `under` or below it, keeps that page and shows `page` in its `slot`. A request for `path` (a reload, a shared
 * link) renders the route's own page.
 */
export interface Intercept {
  readonly path: string
  readonly under: string
  readonly slot: string
  readonly page: Page
}
