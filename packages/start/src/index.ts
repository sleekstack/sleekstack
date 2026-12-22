// Types `virtual:sleek/server-app` in every program that imports `@sleekstack/start`.
import './server-app.js'
export { formFeedback, type FormFeedback, type FormIssue } from './client.js'
export { start } from './start.js'
export { PublicValueError, resolvePublicValues } from './publicValues.js'
export type { PublicDeclarations } from './client.js'
export type { PrerenderOutcome, Start, StartOptions } from './start.js'
export { deliver, type DeliveryOptions } from './delivery.js'
export type { AppCommand } from './command.js'
export type { PageCacheOptions, PageStore } from './pageCache.js'
export { defaultContentSecurityPolicy } from './security.js'
export { atomFeed, type Feed, type FeedEntry, manifest, robots, sitemap, sitemapIndex } from './site.js'
export type { Robots, RobotsRule, SitemapEntry, SitemapIndexEntry, WebManifest } from './site.js'
export { middleware, redirectResponse } from './middleware.js'
export type { Middleware, MiddlewareResult } from './middleware.js'
export type { HeaderRule, PathRule, RedirectRule } from './rules.js'
export type { CorsOptions } from './security.js'
export type {
  ControllerEntry,
  ControllerMethodEntry,
  ControllerOptions,
  DiscoveredApp,
  DiscoveredService,
  FormFeedbackRule,
  RpcMethodOptions,
  RpcOptions,
  RpcWrap,
  Wrap,
} from './app.js'
export {
  type OpenApiDocument,
  type OpenApiOptions,
  openApi,
  openApiJson,
  openApiOf,
  openApiSend,
  openApiViewer,
} from './openapi.js'
export { serviceLayer } from './rpc.js'
export type { GeneratedMethods, GeneratedServiceShape } from './rpc.js'
export {
  BodyTooLarge,
  InvalidPathEncoding,
  MethodNotAllowed,
  NotFoundPage,
  statusOf,
  UnsupportedMediaType,
} from './controller.js'
export type { Method } from './controller.js'
export type { MultipartMethod } from './serverFn.js'
export {
  CheckedUpload,
  type RequestUpload,
  After,
  after,
  clientAddress,
  Cookies,
  InvalidCookie,
  InvalidStatus,
  Request,
  Dispatch,
  ResponseStatus,
} from './services.js'
export type { CookieJar, CookieOptions, RequestServices } from './services.js'
export { DecodeError, readBody } from './wire.js'
export { accessors, Controller, Service } from './class.js'
export type { Accessors, Call, ControllerFunctionsOf, ControllerMethodsOf, Gen } from './class.js'
export { ActionSet, CollectionController, defineActionSet, DetailController } from './action-set.js'
export {
  defaultPage,
  type Ordering,
  type Page,
  type PageOptions,
  pageFields,
  pageOf,
  readOrdering,
  readPage,
} from './page.js'
export type {
  ActionClass,
  ActionControllerClass,
  ActionRouteClass,
  ActionHandlers,
  ActionListPage,
  ActionName,
  ActionPolicy,
  ActionRepository,
  ActionSerializer,
  ActionSetOptions,
  CollectionMethods,
  DetailMethods,
  ResolvedActionSet,
} from './action-set.js'

/** A local path as an absolute URL on the site's public origin: the router's, for Controllers. */
export { absoluteUrl } from '@sleekstack/router'
