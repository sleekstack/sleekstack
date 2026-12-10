# @sleekstack/core

Atoms and the Store that holds their state. Guide: [Atoms](../../apps/docs/content/docs/atoms.mdx).

| Export                         | What it is                                                                                     |
| ------------------------------ | ---------------------------------------------------------------------------------------------- |
| `Atom`                         | `Atom.make`, `Atom.keepAlive` and friends: state defined once, held per Store                  |
| `Result`                       | The state of an Effect atom or an action: initial, success or failure, with a `waiting` flag   |
| `makeAtomStore`, `AtomStore`   | The Store. The browser app makes one and gives it to `startRouter`                             |
| `MissingDependency`, `AtomCycle` | Errors an atom read can fail with                                                            |
