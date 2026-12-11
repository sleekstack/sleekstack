# sleekstack (CLI)

```bash
sleekstack check [--project <tsconfig>] [--json]
sleekstack explain <CODE>
sleekstack make:<page|route|rpc|module|migration|job|mail|listener> ...
sleekstack db:migrate | db:seed | db:fresh [--seed] [--force]
sleekstack jobs:work | schedule:list | routes:list | prerender [origin]
sleekstack build
```

`sleekstack check` reads the app through the TypeScript checker, without running it, and reports a service nothing provides, an error nothing handles, a server file the browser imports, and malformed RPC Files, Layer Files and Controllers. Each error prints as `file:line CODE: message` with its fixes and a docs link; `--json` prints the same as JSON. Exit 0 is clean, 1 is errors, 2 is nothing to check or a crash.

`sleekstack explain <CODE>` prints a code's rule and fixes. Every code is on the [Errors](../../apps/docs/content/docs/errors.mdx) page. `typescript` is a peer dependency.

The `make:` commands write a new file from a template where the app keeps that kind of file, and never overwrite one. `db:*`, `jobs:work`, `schedule:list`, `routes:list` and `prerender` load the app through its own Vite config, so they build the Layer Files the server runs; only `jobs:work` starts the job worker. `sleekstack build` writes the browser build to `dist/client` and a standalone Node server of `server.ts` to `dist/server/index.js`; the app's own `dependencies` stay imports (a native one must be listed), everything else is bundled. `sleekstack help` lists the arguments. A guide is at [`/docs/cli`](../../apps/docs/content/docs/cli.mdx).
