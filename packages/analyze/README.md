# @sleekstack/analyze

The static analyzer behind [`sleekstack check`](../cli). It reads a project through the TypeScript checker and never imports or runs app code.

| Export                  | What it checks                                                                  |
| ----------------------- | ------------------------------------------------------------------------------- |
| `analyzeComponents`     | Each page tree: missing services, unhandled errors, `useLocal` slots, keys      |
| `analyzeServerFiles`    | Server files imported by the browser, and RPC and Controller types              |
| `analyzeRpc`            | RPC Files: method shapes and names                                              |
| `analyzeLayerFiles`     | Layer Files: shapes, cycles and conflicts                                       |
| `analyzeControllers`    | Controllers: method shapes, params and missing services                         |
| `ERROR_CODES`           | Each code's rule, fixes and docs anchor                                         |
