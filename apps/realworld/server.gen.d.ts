// Written by @sleekstack/ui-vite from the Controllers, the RPC Files, and the Layer Files; do not edit.
declare module 'virtual:sleek/server' {
  const layer: import('effect').Layer.Layer<import('virtual:sleek/rpc').ArticlesApi | import('virtual:sleek/rpc').CommentsApi | import('virtual:sleek/rpc').DraftsApi | import('virtual:sleek/rpc').IdentityApi | import('virtual:sleek/rpc').NotificationsApi>
  export default layer
}
declare module 'virtual:sleek/server-registry' {
  const services: ReadonlyArray<import('@sleekstack/start/client').ServerServiceEntryOf<typeof import('virtual:sleek/rpc').ArticlesApi | typeof import('virtual:sleek/rpc').CommentsApi | typeof import('virtual:sleek/rpc').DraftsApi | typeof import('virtual:sleek/rpc').IdentityApi | typeof import('virtual:sleek/rpc').NotificationsApi>>
  export default services
}
declare module 'virtual:sleek/rpc' {
  export interface ArticlesApi {
    readonly 'virtual:sleek/rpc': "ArticlesApi"
  }
  export const ArticlesApi: import('effect').Context.Service<ArticlesApi, import('@sleekstack/start').GeneratedServiceShape<Pick<typeof import("./server/articles-api.rpc"), "create" | "createFromForm" | "delete" | "favorite" | "feed" | "get" | "list" | "readArticle" | "recordView" | "tags" | "unfavorite" | "update">>>
  export interface CommentsApi {
    readonly 'virtual:sleek/rpc': "CommentsApi"
  }
  export const CommentsApi: import('effect').Context.Service<CommentsApi, import('@sleekstack/start').GeneratedServiceShape<Pick<typeof import("./server/comments-api.rpc"), "add" | "delete" | "list">>>
  export interface DraftsApi {
    readonly 'virtual:sleek/rpc': "DraftsApi"
  }
  export const DraftsApi: import('effect').Context.Service<DraftsApi, import('@sleekstack/start').GeneratedServiceShape<Pick<typeof import("./server/drafts-api.rpc"), "discard" | "get" | "keepCover" | "removeCover" | "replaceCover" | "save">>>
  export interface IdentityApi {
    readonly 'virtual:sleek/rpc': "IdentityApi"
  }
  export const IdentityApi: import('effect').Context.Service<IdentityApi, import('@sleekstack/start').GeneratedServiceShape<Pick<typeof import("./server/identity-api.rpc"), "avatarResizeEnabled" | "current" | "follow" | "login" | "logout" | "profile" | "register" | "requestPasswordReset" | "resetPassword" | "settings" | "unfollow" | "update" | "verifyEmail" | "weeklyDigest">>>
  export interface NotificationsApi {
    readonly 'virtual:sleek/rpc': "NotificationsApi"
  }
  export const NotificationsApi: import('effect').Context.Service<NotificationsApi, import('@sleekstack/start').GeneratedServiceShape<Pick<typeof import("./server/notifications-api.rpc"), "inbox" | "markAllRead" | "unread">>>
}
declare module 'virtual:sleek/server-app' {
  /** Each generated Server Service Tag, by key. */
  export interface GeneratedServices {
    readonly ArticlesApi: import('virtual:sleek/rpc').ArticlesApi
    readonly CommentsApi: import('virtual:sleek/rpc').CommentsApi
    readonly DraftsApi: import('virtual:sleek/rpc').DraftsApi
    readonly IdentityApi: import('virtual:sleek/rpc').IdentityApi
    readonly NotificationsApi: import('virtual:sleek/rpc').NotificationsApi
  }
}
declare module 'virtual:sleek/server-app' {
  /** The URL pattern of each discovered Controller by its route name, in match order. */
  export interface Controllers {
    readonly "/admin": "/admin"
    readonly "/admin/[...path]": "/admin/*path"
    readonly "/api": "/api"
    readonly "/api/articles": "/api/articles"
    readonly "/api/articles/feed": "/api/articles/feed"
    readonly "/api/articles/[slug]": "/api/articles/:slug"
    readonly "/api/articles/[slug]/comments": "/api/articles/:slug/comments"
    readonly "/api/articles/[slug]/comments/[id]": "/api/articles/:slug/comments/:id"
    readonly "/api/articles/[slug]/favorite": "/api/articles/:slug/favorite"
    readonly "/api/docs": "/api/docs"
    readonly "/api/openapi.json": "/api/openapi.json"
    readonly "/api/profiles/[username]": "/api/profiles/:username"
    readonly "/api/profiles/[username]/follow": "/api/profiles/:username/follow"
    readonly "/api/tags": "/api/tags"
    readonly "/api/user": "/api/user"
    readonly "/api/users": "/api/users"
    readonly "/api/users/login": "/api/users/login"
    readonly "/api/[...rest]": "/api/*rest"
    readonly "/article/[slug]/opengraph-image.png": "/article/:slug/opengraph-image.png"
    readonly "/avatars/[username]": "/avatars/:username"
    readonly "/covers/[id]": "/covers/:id"
    readonly "/draft-covers/[id]": "/draft-covers/:id"
    readonly "/feed.xml": "/feed.xml"
    readonly "/healthz": "/healthz"
    readonly "/language": "/language"
    readonly "/live/notifications": "/live/notifications"
    readonly "/manifest.webmanifest": "/manifest.webmanifest"
    readonly "/robots.txt": "/robots.txt"
    readonly "/sitemap.xml": "/sitemap.xml"
    readonly "/sitemap/[file]": "/sitemap/:file"
    readonly "/uploads": "/uploads"
    readonly "/uploads/[...key]": "/uploads/*key"
  }
  /** The module of each discovered Controller by its route name. */
  export interface ControllerModules {
    readonly "/admin": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/admin/route").default>
    readonly "/admin/[...path]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/admin/[...path]/route").default>
    readonly "/api": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/route").default>
    readonly "/api/articles": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/articles/route").default>
    readonly "/api/articles/feed": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/articles/feed/route").default>
    readonly "/api/articles/[slug]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/articles/[slug]/route").default>
    readonly "/api/articles/[slug]/comments": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/articles/[slug]/comments/route").default>
    readonly "/api/articles/[slug]/comments/[id]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/articles/[slug]/comments/[id]/route").default>
    readonly "/api/articles/[slug]/favorite": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/articles/[slug]/favorite/route").default>
    readonly "/api/docs": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/docs/route").default>
    readonly "/api/openapi.json": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/openapi.json/route").default>
    readonly "/api/profiles/[username]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/profiles/[username]/route").default>
    readonly "/api/profiles/[username]/follow": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/profiles/[username]/follow/route").default>
    readonly "/api/tags": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/tags/route").default>
    readonly "/api/user": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/user/route").default>
    readonly "/api/users": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/users/route").default>
    readonly "/api/users/login": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/users/login/route").default>
    readonly "/api/[...rest]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/api/[...rest]/route").default>
    readonly "/article/[slug]/opengraph-image.png": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/article/[slug]/opengraph-image.png/route").default>
    readonly "/avatars/[username]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/avatars/[username]/route").default>
    readonly "/covers/[id]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/covers/[id]/route").default>
    readonly "/draft-covers/[id]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/draft-covers/[id]/route").default>
    readonly "/feed.xml": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/feed.xml/route").default>
    readonly "/healthz": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/healthz/route").default>
    readonly "/language": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/language/route").default>
    readonly "/live/notifications": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/live/notifications/route").default>
    readonly "/manifest.webmanifest": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/manifest.webmanifest/route").default>
    readonly "/robots.txt": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/robots.txt/route").default>
    readonly "/sitemap.xml": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/sitemap.xml/route").default>
    readonly "/sitemap/[file]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/sitemap/[file]/route").default>
    readonly "/uploads": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/uploads/route").default>
    readonly "/uploads/[...key]": import('@sleekstack/start').ControllerMethodsOf<typeof import("./app/uploads/[...key]/route").default>
  }
  /** Whether a discovered Controller's pattern matches `pathname`, so a dev server forwards it to `start`. */
  export const isControllerPath: (pathname: string) => boolean
}
