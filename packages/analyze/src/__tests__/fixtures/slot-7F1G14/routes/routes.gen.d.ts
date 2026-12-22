// Written by @sleekstack/ui-vite from the pages in this directory; do not edit.
declare module 'virtual:sleekstack/routes' {
  type Render = () => import('@sleekstack/ui/jsx-runtime').JSX.Element
  type LoadersOf<M> = M extends { readonly loaders: ReadonlyArray<infer L> } ? L : never
  type WithLayouts<M, L extends readonly unknown[]> = [L[number]] extends [never]
    ? M
    : [LoadersOf<M | L[number]>] extends [never]
      ? M
      : Omit<M, "loaders"> & { readonly loaders: ReadonlyArray<LoadersOf<M | L[number]>> }
  type Page<M, L extends readonly unknown[] = []> = { readonly render: Render } & Pick<
    WithLayouts<M, L>,
    Extract<keyof WithLayouts<M, L>, "loaders" | "fallback">
  >
  export const table: {
    readonly "/": "/"
    readonly "/about": "/about"
    readonly "/(shop)/cart": "/cart"
    readonly "/broken": "/broken"
    readonly "/data": "/data"
    readonly "/flaky": "/flaky"
  }
  export const pages: {
    readonly "/": Page<typeof import("./page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/about": Page<typeof import("./about/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/(shop)/cart": Page<typeof import("./(shop)/cart/page.tsx"), [typeof import("./layout.tsx"), typeof import("./(shop)/layout.tsx")]>
    readonly "/broken": Page<typeof import("./broken/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/data": Page<typeof import("./data/page.tsx"), [typeof import("./layout.tsx")]>
    readonly "/flaky": Page<typeof import("./flaky/page.tsx"), [typeof import("./layout.tsx")]>
  }
  export const notFound: Page<typeof import("./not-found.tsx")>["render"]
}
