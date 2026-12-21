# @sleekstack/ui

Components as Effects, with JSX. A component is a function or a generator that yields Effects and returns JSX; its services and errors are in its type. Guides: [UI](../../apps/docs/content/docs/ui.mdx), [Atoms](../../apps/docs/content/docs/atoms.mdx) and [Forms](../../apps/docs/content/docs/forms.mdx).

Set `"jsx": "react-jsx"` and `"jsxImportSource": "@sleekstack/ui"` in the app's `tsconfig.json`; a file that uses JSX then needs no import.

| Export                                               | What it is                                                                                                                                                                                                     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Store`                                              | The app's `AtomStore` as a service                                                                                                                                                                             |
| `useAtomValue`, `useSetAtom`, `useDerivedAtom`       | Read and write atoms in a component                                                                                                                                                                            |
| `useLocal`, `useRef`, `useEffect`                    | Per-instance state, a ref and an effect run after commit                                                                                                                                                       |
| `useAction`, `useFormStatus`, `useOptimistic`        | A form `action` with its `Result` atom, its pending state, an optimistic value                                                                                                                                 |
| `Head`, `Pending`                                    | Document head tags; a fallback while children wait (`stream`: sent after the page)                                                                                                                             |
| `Script`, `ScriptProps`                              | A third-party script added after the window loads, once per `src`; nothing on the server                                                                                                                       |
| `Image`, `ImageProps`                                | Reserves space with `width` and `height`. Loads lazily by default. `priority` selects eager loading and high fetch priority.                                                                                   |
| `Image` with `sized`                                 | Renders one `<img>` with 1x and 2x sources when both URLs are available. Use displayed dimensions for fixed-size avatars.                                                                                      |
| `Image` with `responsive`                            | Renders a `<picture>` with an AVIF source and a WebP `<img>`. The browser selects a width using `sizes` and the width descriptors.                                                                             |
| `mount`, `hydrateMount`, `renderToString`            | The renderers `@sleekstack/router` and `@sleekstack/start` use                                                                                                                                                 |
| `StreamOptions.onOutcome`                            | Reports `complete`, `interrupted`, `missing`, `redirect` or `failed` for one render. Only `complete` includes every swap and the final data transfer. `start` also checks the consumed body before sharing it. |
| `renderToStream`, `streamScript`, `streamScriptHash` | `onHead` receives the shell's tags. Each resolved `<Pending stream>` carries its content and head changes. The inline script applies both.                                                                     |

## Responsive images

Choose `responsive` or `sized`, not both. For `responsive`, pass the oriented source dimensions, a nonempty `sizes` string, positive integer `widths` and `url(src, width, format)`. `Image` caps candidates at the source width, removes duplicates and sorts them. The smallest WebP URL is the fallback `src`.

Choose widths that the server actually returns. [Conduit's Article cover](../../apps/realworld/app/article/%5Bslug%5D/page.tsx) uses 400 and 800 pixels. The browser selects WebP when it does not support AVIF. A failed AVIF download does not guarantee a WebP retry.

## Streamed head changes

Head precedence follows the render tree, not completion order. Without the swap script, the browser keeps the shell's head. If you pinned the old script hash in `script-src`, replace it with the current `streamScriptHash` from `@sleekstack/ui`. A late redirect or not-found result cannot change a status already sent.
