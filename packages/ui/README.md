# @sleekstack/ui

Components as Effects, with JSX. A component is a function or a generator that yields Effects and returns JSX; its services and errors are in its type. Guides: [UI](../../apps/docs/content/docs/ui.mdx), [Atoms](../../apps/docs/content/docs/atoms.mdx) and [Forms](../../apps/docs/content/docs/forms.mdx).

Files that use it start with `/** @jsxImportSource @sleekstack/ui */`.

| Export                                                         | What it is                                                              |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `Store`                                                        | The app's `AtomStore` as a service                                      |
| `useAtomValue`, `useSetAtom`, `useDerivedAtom`                 | Read and write atoms in a component                                     |
| `useLocal`, `useRef`, `useEffect`                              | Per-instance state, a ref and an effect run after commit                |
| `useAction`, `useFormStatus`, `useOptimistic`                  | A form `action` with its `Result` atom, its pending state, an optimistic value |
| `Head`, `Pending`                                              | Document head tags; a fallback while children wait                      |
| `mount`, `hydrateMount`, `renderToString`                      | The renderers `@sleekstack/router` and `@sleekstack/start` use          |
