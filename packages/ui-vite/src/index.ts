import type { Plugin } from 'vite'
import { routes, type RoutesOptions } from './routes.js'
import { serverServices, type ServerServicesOptions } from './server-services.js'

export type { RoutesOptions } from './routes.js'
export { serverServices, type ServerServicesOptions } from './server-services.js'

/** Options of {@link sleekstack}. */
export type SleekstackOptions = RoutesOptions & ServerServicesOptions

/**
 * The SleekStack Vite plugins: file-based routes (`virtual:sleekstack/routes`) and the server modules (`virtual:sleek/rpc`,
 * `virtual:sleek/server`, `virtual:sleek/server-registry` and the discovered app `virtual:sleek/server-app`).
 */
export const sleekstack = (options: SleekstackOptions = {}): Array<Plugin> => [routes(options), serverServices(options)]

// Content sites: MDX pages, prerender, search and Open Graph images. The docs site uses it.
export { type DocsOptions, sleekContent } from './plugin.js'
export { touchIcons, type TouchIconsOptions } from './touch-icons.js'
export {
  type FontFamily,
  type FontFile,
  type FontMetrics,
  fallbackFace,
  fontMetrics,
  fonts,
  fontsCss,
} from './fonts.js'
