import { Head, type Node } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Effect } from 'effect'

/** A page's document metadata: its title, description, canonical URL and Open Graph tags. */
export interface Metadata {
  readonly title?: string
  readonly description?: string
  /** The page's canonical URL: `<link rel="canonical">`. */
  readonly canonical?: string
  /** `og:*` tags; `title` and `description` default to the page's. */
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
 * (`Effect.map(useLoader(article), (a) => ({ title: a.title }))`).
 */
export type MetadataExport<E = never, R = never> = Metadata | Effect.Effect<Metadata, E, R>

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

/**
 * The `Head` tags of one `metadata` export. The router renders one per layout and page, outer first, so a page's
 * tag replaces its layouts' with the same name. A page's sits beside it, inside its `error` and `loading` files, so a
 * failed read renders the error file; under a `loading` file its tags arrive with the streamed page, set by the
 * browser.
 */
export const MetadataHead = (props: { readonly metadata: MetadataExport<any, any> }): Effect.Effect<Node> =>
  Effect.flatMap(Effect.isEffect(props.metadata) ? props.metadata : Effect.succeed(props.metadata), (m) =>
    jsx(Head, { children: tags(m) }),
  ) as Effect.Effect<Node>
