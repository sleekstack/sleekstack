/**
 * packages/analyze/src/model.ts
 *
 * The shared report types: a located error and the component trees, read from declarations, never from executing
 * app code.
 */

import type { AnalyzeCode } from './errorCodes.js'

export type { AnalyzeCode, ErrorHelp } from './errorCodes.js'

export interface Location {
  /** Path relative to the tsconfig's directory. */
  readonly file: string
  /** 1-based. */
  readonly line: number
  /** 1-based, with `endLine` / `endColumn`: set where a source node is at hand. */
  readonly column?: number
  readonly endLine?: number
  readonly endColumn?: number
}

export interface AnalyzeError extends Location {
  readonly code: AnalyzeCode
  readonly message: string
  /** Remedies from the error table, most likely first. */
  readonly fix: readonly string[]
  /** Docs path (with anchor) for the code. */
  readonly docs: string
}

/**
 * One node of a component tree read from an `@sleekstack/ui` `mount` call. `requires` / `errors` are the
 * Tag names and error `_tag`s of a component's `Effect<Node, E, R>`; `closure` marks a host `onXxx` event closure,
 * whose errors nothing handles. `provide` and `catch` are what a router root adds around its pages.
 */
export type UiNode = Location &
  (
    | {
        readonly kind: 'component'
        readonly name: string
        readonly closure?: boolean
        readonly requires: readonly string[]
        readonly errors: readonly string[]
        readonly children: readonly UiNode[]
      }
    | {
        readonly kind: 'provide'
        readonly provides: readonly string[]
        readonly requires: readonly string[]
        readonly children: readonly UiNode[]
      }
    | { readonly kind: 'catch'; readonly tag: string; readonly children: readonly UiNode[] }
    | { readonly kind: 'unresolved'; readonly message: string }
  )

/** One `mount(app, { layer })` call: the Tags its layer provides and the tree of `app`. */
export interface ComponentTree extends Location {
  readonly provides: readonly string[]
  readonly root: UiNode
}

export interface ComponentReport {
  readonly trees: readonly ComponentTree[]
  readonly errors: readonly AnalyzeError[]
}
