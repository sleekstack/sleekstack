# @sleekstack/testing

Test helpers for Vitest and jsdom. Guide: [Testing](../../apps/docs/content/docs/testing.mdx).

| Export                         | What it does                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------- |
| `flush(options?)`              | Waits until the renderer has no work in flight: re-runs, effects and pending content         |
| `FlushTimeout`                 | Work was still in flight after `maxRounds` ticks                                             |
| `render(app, options)`         | Mounts a component into a `div` for a test                                                   |
