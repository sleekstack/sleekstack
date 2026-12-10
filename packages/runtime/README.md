# @sleekstack/runtime

The Effect runtime `@sleekstack/start` serves requests on. Apps do not call it directly.

| Export                               | What it does                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| `configureRuntime(config)`           | Builds the process's runtime from a Layer                                           |
| `runEffect(effect, options?)`        | Runs an Effect on it; `request` adds a Layer built per call                         |
| `RuntimeNotConfigured`               | `runEffect` before `configureRuntime`                                               |
