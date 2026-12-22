import { Context, Data } from 'effect'

/** App types printed like the router's own `Route` and `NotFound`. */
export class Route extends Context.Service<Route, string>()('AppRoute') {}
export class NotFound extends Data.TaggedError('NotFound')<{}> {}
