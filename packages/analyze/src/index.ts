/**
 * packages/analyze/src/index.ts
 *
 * `@sleekstack/analyze`: the static analyzer behind `sleekstack check` and the Vite plugin. Each pass reads a tsconfig
 * project through the TypeScript checker; no app module is imported or executed.
 */

export type * from './model'
export { ERROR_CODES } from './errorCodes'

/** The `@sleekstack/ui` component pass: one tree per `mount`, `startRouter` or `handle` call, and its errors. */
export { analyzeComponents } from './components'

/** The server-only files and the test-file predicate, shared by `sleekstack check` and the Vite plugin. */
export { type AppDirs, analyzeServerFiles, isServerOnly, SERVER_ONLY } from './serverServices'
export { TEST_FILE } from './extract'
/** The Controller pass: routes, methods and their input Schemas, and the route derivation the plugin shares. */
export { analyzeControllers, controllerRoute } from './controllers'
export type {
  ControllerDecl,
  ControllerDependency,
  ControllerMethod,
  ControllerMethodName,
  ControllerReport,
  ControllerRoute,
} from './controllers'
export type { MethodSchema, PropertySchema, TaggedErrorSchema, TypeSchema } from './typeSchema'
/** The Layer File pass: the `*.layer.ts` files in composition order. */
export { analyzeLayerFiles } from './layerFiles'
export type { LayerFileDecl, LayerFileReport } from './layerFiles'
/** The RPC pass: RPC File services with their method Schemas. */
export { analyzeRpc } from './rpc'
export type { RpcMethod, RpcReport, RpcServiceDecl } from './rpc'
