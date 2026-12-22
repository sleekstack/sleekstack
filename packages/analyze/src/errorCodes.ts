/**
 * packages/analyze/src/errorCodes.ts
 *
 * The closed set of analyzer error codes and their help: one entry per code, typed
 * `Record<AnalyzeCode, …>` so a code without an entry (or an entry without a code) fails to compile.
 * `docs` is a path into the docs app's errors page.
 */

import type { AnalyzeError, Location } from './model.js'

export type AnalyzeCode =
  | 'MissingDependency'
  | 'Unresolvable'
  | 'Unresolved'
  | 'UnhandledError'
  | 'ConditionalSlot'
  | 'MissingKey'
  | 'ServerServiceTypeNotSerializable'
  | 'ServerFileInClientGraph'
  | 'ControllerMethodShape'
  | 'ControllerParamsMismatch'
  | 'LayerFileCycle'
  | 'LayerFileConflict'
  | 'ServerFileShape'
  | 'RpcMethodShape'
  | 'RpcNameCollision'

export interface ErrorHelp {
  /** What the analyzer checks. */
  readonly rule: string
  /** Remedies, most likely first. */
  readonly fix: readonly string[]
  /** Docs path with the anchor of the code's section. */
  readonly docs: string
}

const DEPS = '/docs/errors#dependency-errors'
const READ = '/docs/errors#analyzer-read-errors'
const UI = '/docs/errors#component-errors'
const CONTROLLER = '/docs/errors#controller-errors'
const FILES = '/docs/errors#server-file-errors'
const RPC = '/docs/errors#rpc-errors'

export const ERROR_CODES: Readonly<Record<AnalyzeCode, ErrorHelp>> = {
  MissingDependency: {
    rule: 'Every Tag a Controller, wrap or component requires is provided: by a Layer File, a wrap above it, or the root layer.',
    fix: [
      'Add a *.layer.ts file that provides the Tag',
      'Provide the Tag in the root layer (mount, startRouter or handle)',
    ],
    docs: DEPS,
  },
  Unresolvable: {
    rule: 'Every declaration in the graph is statically readable; the analyzer fails closed.',
    fix: ['Use a literal or a direct reference instead of a computed value', 'Annotate the value with its Layer type'],
    docs: READ,
  },
  Unresolved: {
    rule: 'Every component and Layer in a mount tree is statically readable (no any, no dynamically picked component).',
    fix: ['Type the component or Layer explicitly', 'Render the component directly instead of picking it at run time'],
    docs: UI,
  },
  UnhandledError: {
    rule: 'Every tagged error a component can fail with is caught before mount.',
    fix: [
      'Handle the error inside the component (`Effect.catchTag`)',
      "Add an `error.tsx` to the page's folder, or map the error to a router error or a fallback node",
    ],
    docs: UI,
  },
  ConditionalSlot: {
    rule: "useLocal is called at the top level of a component's generator body (`function*` or `Effect.gen`): not inside a condition, loop, nested or helper function, or after an early return.",
    fix: [
      'Move the useLocal call to the top of the component body, before any conditional return',
      'Keep the local state in the component and pass it to the helper as an argument',
    ],
    docs: UI,
  },
  MissingKey: {
    rule: 'Every element or component a .map / .flatMap / Array.from callback renders as children carries a key prop.',
    fix: [
      "Add a key prop unique among the siblings, such as the item's id",
      'Wrap a returned fragment in an element that carries the key',
    ],
    docs: UI,
  },
  ServerServiceTypeNotSerializable: {
    rule: 'RPC and Controller method types are JSON-shaped: primitives, literals, unions, arrays, plain objects, string-keyed records; RPC errors are Data.TaggedError or Schema.TaggedError classes.',
    fix: ['Use a JSON-shaped type (a string for a Date, an array for a Set)', 'Reference a Schema for the value'],
    docs: RPC,
  },
  ServerFileInClientGraph: {
    rule: 'No server-only file (*.rpc.ts, *.layer.ts, a route.ts or _defaults.ts under the app directory, or a file in the services/ folder of a module) is value-imported, directly or not, by a module importing virtual:sleek/server or virtual:sleek/rpc, nor holds a Schema or error class a generated client imports.',
    fix: ['Use `import type` for types', 'Move a Schema or error class an RPC method uses into a client-safe module'],
    docs: FILES,
  },
  ControllerMethodShape: {
    rule: 'A Controller method is a named export GET, HEAD, POST, PUT, PATCH, DELETE or OPTIONS: a function of one object `{ params?, query?, body? }` (body only on POST, PUT, PATCH, DELETE), a `function*` (its written return type a `Gen`) or a function returning an Effect, no `any`; params and query decode from strings. Or the file exports one default class and no named methods. The class extends `Controller(...)` directly and declares HTTP-named generator methods with a written `Gen`, or extends a `defineActionSet(...)` collection or detail, `CollectionController(...)`, or `DetailController(...)`. These classes can define action methods that yield Effects or return an Effect, or inherit actions from the options.',
    fix: [
      'Name the export in capitals (`GET`, not `get`), or give a helper another name',
      'Take one object with only params, query and body',
      'Reference a Schema that encodes to strings for params and query',
      'In a class Controller with written methods, extend `Controller(...)` directly and write each method `*GET(input): Gen<A, E, R>`',
      'On a Collection or Detail Controller, write an action such as `*list` or `*retrieve` as a class method, or supply the action in the options',
    ],
    docs: CONTROLLER,
  },
  ControllerParamsMismatch: {
    rule: "The keys of a Controller method's params equal its path's params (`[id]` is `params.id`).",
    fix: ['Name each params key after a path param', 'Declare params with every path param on each method'],
    docs: CONTROLLER,
  },
  LayerFileCycle: {
    rule: 'Layer Files may not require each other in a cycle.',
    fix: ['Break the cycle: move the shared part into a third Layer File both require'],
    docs: FILES,
  },
  LayerFileConflict: {
    rule: 'Each Tag is provided by one Layer File at most.',
    fix: ['Remove one of the Layer Files, or have one provide another Tag'],
    docs: FILES,
  },
  ServerFileShape: {
    rule: "A *.layer.ts file's default export is a Layer, not typed `any`; an RPC File's service name, from its file name, is [A-Za-z][A-Za-z0-9]*; the server directory holds only RPC Files and its `_defaults.ts`.",
    fix: [
      "Move a file that is not an RPC File out of server/, into a module's services/ folder",
      'Export the Layer as the default export (`export default Layer.effect(...)`)',
      'Write out the Layer type instead of `any`',
      'Rename the RPC File',
    ],
    docs: FILES,
  },
  RpcMethodShape: {
    rule: 'An RPC method is an exported function declaration, or an arrow or function expression on an exported const, written `(input?: T) => Effect.Effect<A, E, R>`: one typed parameter at most, no generics, async, Effect.fn or `any`, not a Response, R naming no generated Tag.',
    fix: [
      'Write out the parameter and return types',
      'Return the value, not a Response; use a Controller for another shape',
      "Require the other service's dependencies, not its generated Tag",
    ],
    docs: RPC,
  },
  RpcNameCollision: {
    rule: 'RPC File Tag names and Layer File output Tag keys are unique.',
    fix: ['Rename the RPC File', 'Rename the other Tag'],
    docs: RPC,
  },
}

/** An error with its code's fix and docs filled in. */
export const analyzeError = (code: AnalyzeCode, message: string, at: Location): AnalyzeError => ({
  ...at,
  code,
  message,
  fix: ERROR_CODES[code].fix,
  docs: ERROR_CODES[code].docs,
})
