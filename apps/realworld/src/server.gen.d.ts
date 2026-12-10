// Written by @sleekstack/ui-vite from the Controllers, the RPC Files, and the Layer Files; do not edit.
declare module 'virtual:sleek/server' {
  const layer: import('effect').Layer.Layer<import('virtual:sleek/rpc').ArticlesApi | import('virtual:sleek/rpc').CommentsApi | import('virtual:sleek/rpc').IdentityApi>
  export default layer
}
declare module 'virtual:sleek/server-registry' {
  const services: ReadonlyArray<import('@sleekstack/start/client').ServerServiceEntryOf<typeof import('virtual:sleek/rpc').ArticlesApi | typeof import('virtual:sleek/rpc').CommentsApi | typeof import('virtual:sleek/rpc').IdentityApi>>
  export default services
}
declare module 'virtual:sleek/rpc' {
  export interface ArticlesApi {
    readonly 'virtual:sleek/rpc': "ArticlesApi"
  }
  export const ArticlesApi: import('effect').Context.Tag<ArticlesApi, import('@sleekstack/start').GeneratedServiceShape<Pick<typeof import("../server/articles-api.rpc"), "create" | "delete" | "favorite" | "feed" | "get" | "list" | "tags" | "unfavorite" | "update">>>
  export interface CommentsApi {
    readonly 'virtual:sleek/rpc': "CommentsApi"
  }
  export const CommentsApi: import('effect').Context.Tag<CommentsApi, import('@sleekstack/start').GeneratedServiceShape<Pick<typeof import("../server/comments-api.rpc"), "add" | "delete" | "list">>>
  export interface IdentityApi {
    readonly 'virtual:sleek/rpc': "IdentityApi"
  }
  export const IdentityApi: import('effect').Context.Tag<IdentityApi, import('@sleekstack/start').GeneratedServiceShape<Pick<typeof import("../server/identity-api.rpc"), "current" | "follow" | "login" | "logout" | "profile" | "register" | "unfollow" | "update">>>
}
declare module 'virtual:sleek/server-app' {
  /** Each generated Server Service Tag, by key. */
  export interface GeneratedServices {
    readonly ArticlesApi: import('virtual:sleek/rpc').ArticlesApi
    readonly CommentsApi: import('virtual:sleek/rpc').CommentsApi
    readonly IdentityApi: import('virtual:sleek/rpc').IdentityApi
  }
}
declare module 'virtual:sleek/server-app' {
  /** The URL pattern of each discovered Controller by its route name, in match order. */
  export interface Controllers {
    readonly "/api": "/api"
    readonly "/api/articles": "/api/articles"
    readonly "/api/articles/feed": "/api/articles/feed"
    readonly "/api/articles/[slug]": "/api/articles/:slug"
    readonly "/api/articles/[slug]/comments": "/api/articles/:slug/comments"
    readonly "/api/articles/[slug]/comments/[id]": "/api/articles/:slug/comments/:id"
    readonly "/api/articles/[slug]/favorite": "/api/articles/:slug/favorite"
    readonly "/api/profiles/[username]": "/api/profiles/:username"
    readonly "/api/profiles/[username]/follow": "/api/profiles/:username/follow"
    readonly "/api/tags": "/api/tags"
    readonly "/api/user": "/api/user"
    readonly "/api/users": "/api/users"
    readonly "/api/users/login": "/api/users/login"
    readonly "/api/[...rest]": "/api/*rest"
  }
  /** The module of each discovered Controller by its route name. */
  export interface ControllerModules {
    readonly "/api": typeof import("../app/api/route")
    readonly "/api/articles": import('@sleekstack/start').ControllerMethodsOf<typeof import("../app/api/articles/route").default>
    readonly "/api/articles/feed": import('@sleekstack/start').ControllerMethodsOf<typeof import("../app/api/articles/feed/route").default>
    readonly "/api/articles/[slug]": import('@sleekstack/start').ControllerMethodsOf<typeof import("../app/api/articles/[slug]/route").default>
    readonly "/api/articles/[slug]/comments": import('@sleekstack/start').ControllerMethodsOf<typeof import("../app/api/articles/[slug]/comments/route").default>
    readonly "/api/articles/[slug]/comments/[id]": import('@sleekstack/start').ControllerMethodsOf<typeof import("../app/api/articles/[slug]/comments/[id]/route").default>
    readonly "/api/articles/[slug]/favorite": import('@sleekstack/start').ControllerMethodsOf<typeof import("../app/api/articles/[slug]/favorite/route").default>
    readonly "/api/profiles/[username]": typeof import("../app/api/profiles/[username]/route")
    readonly "/api/profiles/[username]/follow": typeof import("../app/api/profiles/[username]/follow/route")
    readonly "/api/tags": import('@sleekstack/start').ControllerMethodsOf<typeof import("../app/api/tags/route").default>
    readonly "/api/user": typeof import("../app/api/user/route")
    readonly "/api/users": typeof import("../app/api/users/route")
    readonly "/api/users/login": typeof import("../app/api/users/login/route")
    readonly "/api/[...rest]": typeof import("../app/api/[...rest]/route")
  }
  /** Whether a discovered Controller's pattern matches `pathname`, so a dev server forwards it to `start`. */
  export const isControllerPath: (pathname: string) => boolean
}
