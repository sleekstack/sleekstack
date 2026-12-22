import { Head, type Node } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect } from 'effect'
import { absoluteUrl } from './base.js'

/** A page's document metadata: its title, description, canonical URL and Open Graph tags. */
export interface Metadata {
  readonly title?: string
  readonly description?: string
  /** The page's canonical URL: `<link rel="canonical">`. A local path (`/article/x`) becomes absolute (`absoluteUrl`). */
  readonly canonical?: string
  /**
   * `og:*` tags; `title` and `description` default to the page's, and `url` to the canonical URL. A local `url` or
   * `image` becomes absolute, as `canonical` does.
   */
  readonly openGraph?: {
    readonly title?: string
    readonly description?: string
    readonly type?: string
    readonly url?: string
    readonly image?: string
  }
}

/**
 * A layout's or page's `metadata` export: the tags as they are, or an Effect that reads them, from loaders say
 * (`Effect.map(useLoader(article), (a) => ({ title: a.title }))`), or a `function*` that yields Effects and returns them.
 */
export type MetadataExport<E = never, R = never> =
  Metadata | Effect.Effect<Metadata, E, R> | (() => Effect.fn.Return<Metadata, E, R>)

const resolved = (m: Metadata): Effect.Effect<Metadata> =>
  Effect.gen(function* () {
    const local = (url: string | undefined) => (url === undefined ? Effect.succeed(undefined) : absoluteUrl(url))
    const canonical = yield* local(m.canonical)
    const og = m.openGraph
    return {
      ...m,
      ...(canonical !== undefined && { canonical }),
      ...(og && {
        openGraph: {
          ...og,
          ...((og.url ?? canonical) !== undefined && { url: og.url ? yield* local(og.url) : canonical }),
          ...(og.image !== undefined && { image: yield* local(og.image) }),
        },
      }),
    }
  })

const tags = (m: Metadata): Array<Effect.Effect<Node>> => {
  const og = m.openGraph && { title: m.title, description: m.description, ...m.openGraph }
  const meta = (attrs: Record<string, string>) => jsx('meta', attrs)
  return [
    ...(m.title === undefined ? [] : [jsx('title', { children: m.title })]),
    ...(m.description === undefined ? [] : [meta({ name: 'description', content: m.description })]),
    ...(m.canonical === undefined ? [] : [jsx('link', { rel: 'canonical', href: m.canonical })]),
    ...Object.entries(og ?? {}).flatMap(([k, v]) =>
      v === undefined ? [] : [meta({ property: `og:${k}`, content: v })],
    ),
  ]
}

// A Tag is a class and an Effect, so `isEffect` is asked before `typeof`.
const read = (m: MetadataExport<any, any>): Effect.Effect<Metadata, any, any> =>
  Effect.isEffect(m) ? m : typeof m === 'function' ? Effect.gen(m) : Effect.succeed(m)

/**
 * The `Head` tags of one `metadata` export. The router renders one per layout and page, outer first, so a page's
 * tag replaces its layouts' with the same name. A page's sits beside it, inside its `error` and `loading` files, so a
 * failed read renders the error file; under a `loading` file its tags arrive with the streamed page, set by the
 * browser.
 */
export const MetadataHead = (props: { readonly metadata: MetadataExport<any, any> }): Effect.Effect<Node> =>
  Effect.flatMap(Effect.flatMap(read(props.metadata), resolved), (m) =>
    jsx(Head, { children: tags(m) }),
  ) as Effect.Effect<Node>
