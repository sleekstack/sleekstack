// Written by @sleekstack/ui-vite from the route files in this directory; do not edit.
declare module 'virtual:sleekstack/routes' {
  type Render = () => import('@sleekstack/ui/jsx-runtime').JSX.Element
  type Page<M> = { readonly render: Render } & Pick<M, Extract<keyof M, "loaders" | "fallback">>
  export const table: {
    readonly "/": "/"
    readonly "/gone": "/gone"
  }
  export const pages: { // @error Unresolved
    readonly "/": Page<typeof import("./page.tsx")>
    readonly "/gone": Page<typeof import("./gone/page.tsx")>
  }
}
