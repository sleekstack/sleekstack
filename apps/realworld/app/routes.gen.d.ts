// Written by @sleekstack/ui-vite from the pages in this directory; do not edit.
declare module 'virtual:sleekstack/routes' {
  export type SlotPages = [["(home)/layout.tsx", "sidebar", "/tag/:tag", typeof import("./(home)/@sidebar/tag/[tag]/page.tsx")]]
  type Render = () => import('@sleekstack/ui/jsx-runtime').JSX.Element
  type LoadersOf<M> = M extends { readonly loaders: ReadonlyArray<infer L> } ? L : never
  type WithLayouts<M, L extends readonly unknown[]> = [L[number]] extends [never]
    ? M
    : [LoadersOf<M | L[number]>] extends [never]
      ? M
      : Omit<M, "loaders"> & { readonly loaders: ReadonlyArray<LoadersOf<M | L[number]>> }
  type Page<M, L extends readonly unknown[] = []> = { readonly render: Render; readonly load?: () => Promise<unknown> } & Pick<
    WithLayouts<M, L>,
    Extract<keyof WithLayouts<M, L>, "loaders" | "fallback" | "revalidate" | "staticParams">
  >
  export const table: {
    readonly "/(home)": "/"
    readonly "/article/[slug]": "/article/:slug"
    readonly "/article/[slug]/stream": "/article/:slug/stream"
    readonly "/(guarded)/editor": "/editor"
    readonly "/(guarded)/editor/[slug]": "/editor/:slug"
    readonly "/(guarded)/feed": "/feed"
    readonly "/forgot-password": "/forgot-password"
    readonly "/login": "/login"
    readonly "/(guarded)/notifications": "/notifications"
    readonly "/(guarded)/preview": "/preview"
    readonly "/(guarded)/preview/[slug]": "/preview/:slug"
    readonly "/profile/[username]": "/profile/:username"
    readonly "/profile/[username]/favorites": "/profile/:username/favorites"
    readonly "/register": "/register"
    readonly "/reset-password/[token]": "/reset-password/:token"
    readonly "/(guarded)/settings": "/settings"
    readonly "/(home)/tag/[tag]": "/tag/:tag"
    readonly "/verify-email/[token]": "/verify-email/:token"
  }
  export const pages: {
    readonly "/(home)": Page<typeof import("./(home)/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(home)/layout.tsx")]>
    readonly "/article/[slug]": Page<typeof import("./article/[slug]/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/article/[slug]/stream": Page<typeof import("./article/[slug]/stream/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/(guarded)/editor": Page<typeof import("./(guarded)/editor/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(guarded)/layout.tsx")]>
    readonly "/(guarded)/editor/[slug]": Page<typeof import("./(guarded)/editor/[slug]/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(guarded)/layout.tsx")]>
    readonly "/(guarded)/feed": Page<typeof import("./(guarded)/feed/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(guarded)/layout.tsx"), typeof import("./(guarded)/feed/layout.tsx")]>
    readonly "/forgot-password": Page<typeof import("./forgot-password/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/login": Page<typeof import("./login/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/(guarded)/notifications": Page<typeof import("./(guarded)/notifications/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(guarded)/layout.tsx")]>
    readonly "/(guarded)/preview": Page<typeof import("./(guarded)/preview/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(guarded)/layout.tsx")]>
    readonly "/(guarded)/preview/[slug]": Page<typeof import("./(guarded)/preview/[slug]/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(guarded)/layout.tsx")]>
    readonly "/profile/[username]": Page<typeof import("./profile/[username]/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/profile/[username]/favorites": Page<typeof import("./profile/[username]/favorites/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/register": Page<typeof import("./register/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/reset-password/[token]": Page<typeof import("./reset-password/[token]/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/(guarded)/settings": Page<typeof import("./(guarded)/settings/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(guarded)/layout.tsx")]>
    readonly "/(home)/tag/[tag]": Page<typeof import("./(home)/tag/[tag]/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(home)/layout.tsx")]>
    readonly "/verify-email/[token]": Page<typeof import("./verify-email/[token]/page.tsx"), [typeof import("./layout.tsx")]>
  }
  /** The intercepting pages in slot folders, for `router({ intercepts })`. */
  export const intercepts: ReadonlyArray<import('@sleekstack/router').Intercept>
  export const notFound: Page<typeof import("./not-found.tsx")>["render"]
}
