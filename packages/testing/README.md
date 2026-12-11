# @sleekstack/testing

Test helpers for Vitest: a runner for server code, and jsdom helpers for components. Guide: [Testing](../../apps/docs/content/docs/testing.mdx).

| Export                         | What it does                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `testRunner(layer)`            | Runs each Effect over `layer` built afresh and the test clock, frozen at 0                    |
| `flush(options?)`              | Waits until the renderer has no work in flight: re-runs, effects and pending content         |
| `FlushTimeout`                 | Work was still in flight after `maxRounds` ticks                                             |
| `render(app, options)`         | Mounts a component into a `div` for a test                                                   |
