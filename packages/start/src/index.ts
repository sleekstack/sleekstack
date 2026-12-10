// Types `virtual:sleek/server-app` in every program that imports `@sleekstack/start`.
import './server-app'
export { start } from './start'
export type { Start, StartOptions } from './start'
export { defaultContentSecurityPolicy } from './security'
export type { CorsOptions } from './security'
export type {
  ControllerEntry,
  ControllerMethodEntry,
  ControllerOptions,
  DiscoveredApp,
  DiscoveredService,
  RpcWrap,
  Wrap,
} from './app'
export { type OpenApiDocument, type OpenApiOptions, openApi, openApiJson, openApiOf, openApiViewer } from './openapi'
export { serviceLayer } from './rpc'
export type { GeneratedMethods, GeneratedServiceShape } from './rpc'
export { BodyTooLarge, InvalidPathEncoding, MethodNotAllowed, UnsupportedMediaType } from './controller'
export type { Method } from './controller'
export { clientAddress, Cookies, InvalidCookie, InvalidStatus, Request, ResponseStatus } from './services'
export type { CookieJar, CookieOptions, RequestServices } from './services'
export { DecodeError } from './wire'
export { accessors, Controller, Service } from './class'
export type { Accessors, Call, ControllerMethodsOf, Gen } from './class'
