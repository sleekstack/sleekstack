// Types `virtual:sleek/server-app` in every program that imports `@sleekstack/start`.
import './server-app'
export { formFeedback, type FormFeedback, type FormIssue } from './client'
export { start } from './start'
export { PublicValueError, resolvePublicValues } from './publicValues'
export type { PublicDeclarations } from './client'
export type { PrerenderOutcome, Start, StartOptions } from './start'
export { deliver, type DeliveryOptions } from './delivery'
export type { AppCommand } from './command'
export type { PageCacheOptions, PageStore } from './pageCache'
export { defaultContentSecurityPolicy } from './security'
export { atomFeed, type Feed, type FeedEntry, manifest, robots, sitemap, sitemapIndex } from './site'
export type { Robots, RobotsRule, SitemapEntry, SitemapIndexEntry, WebManifest } from './site'
export { middleware, redirectResponse } from './middleware'
export type { Middleware, MiddlewareResult } from './middleware'
export type { HeaderRule, PathRule, RedirectRule } from './rules'
export type { CorsOptions } from './security'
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
} from './app'
export {
  type OpenApiDocument,
  type OpenApiOptions,
  openApi,
  openApiJson,
  openApiOf,
  openApiSend,
  openApiViewer,
} from './openapi'
export { serviceLayer } from './rpc'
export type { GeneratedMethods, GeneratedServiceShape } from './rpc'
export {
  BodyTooLarge,
  InvalidPathEncoding,
  MethodNotAllowed,
  NotFoundPage,
  statusOf,
  UnsupportedMediaType,
} from './controller'
export type { Method } from './controller'
export type { MultipartMethod } from './serverFn'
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
} from './services'
export type { CookieJar, CookieOptions, RequestServices } from './services'
export { DecodeError, readBody } from './wire'
export { accessors, Controller, Service } from './class'
export type { Accessors, Call, ControllerFunctionsOf, ControllerMethodsOf, Gen } from './class'
export { ActionSet, CollectionController, defineActionSet, DetailController } from './action-set'
export {
  defaultPage,
  type Ordering,
  type Page,
  type PageOptions,
  pageFields,
  pageOf,
  readOrdering,
  readPage,
} from './page'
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
} from './action-set'

/** A local path as an absolute URL on the site's public origin: the router's, for Controllers. */
export { absoluteUrl } from '@sleekstack/router'
