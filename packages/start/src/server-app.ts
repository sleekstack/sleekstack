// The discovered app's module, served by `serverServices()` from `@sleekstack/ui-vite`. The generated declaration
// merges into the interfaces, which are empty without it.
declare module 'virtual:sleek/server-app' {
  const app: import('./app.js').DiscoveredApp
  export default app
  /** The module of each discovered Controller by its route name. */
  export interface ControllerModules {}
  /** Each generated Server Service Tag (one per RPC File), by its name. */
  export interface GeneratedServices {}
}
