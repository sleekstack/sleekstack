/** `@sleekstack/core`: atoms and the store that runs them. */
export { MissingDependency, AtomCycle } from './errors'
/** Atom definitions: `make`, `writable`, `family`, `keepAlive`, `setIdleTTL`. */
export * as Atom from './atom/Atom'
/** The async state of Effect and Stream atoms. */
export * as Result from './atom/Result'
export { makeAtomStore, type AtomStore, type AtomStoreOptions } from './atom/AtomStore'
