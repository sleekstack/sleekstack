/** `@sleekstack/runtime`: builds an app's Layers, runs Effects on them, and owns the process they run in. */
export {
  appRuntime,
  configureRuntime,
  onStop,
  runEffect,
  RuntimeNotConfigured,
  type AppRuntime,
  type ControlFlowClassifier,
  type ErrorInfo,
  type ErrorSink,
  type RunEffectOptions,
  type RuntimeConfig,
} from './runtime.js'
export { runProcess, type ProcessOptions } from './process.js'
