# sleekstack (CLI)

```bash
sleekstack check [--project <tsconfig>] [--json]
sleekstack explain <CODE>
```

`sleekstack check` reads the app through the TypeScript checker, without running it, and reports a service nothing provides, an error nothing handles, a server file the browser imports, and malformed RPC Files, Layer Files and Controllers. Each error prints as `file:line CODE: message` with its fixes and a docs link; `--json` prints the same as JSON. Exit 0 is clean, 1 is errors, 2 is nothing to check or a crash.

`sleekstack explain <CODE>` prints a code's rule and fixes. Every code is on the [Errors](../../apps/docs/content/docs/errors.mdx) page. `typescript` is a peer dependency.
