/**
 * packages/cli/src/commands.ts
 *
 * The app commands. `make:*` writes a new file from a template into the app's folders and never overwrites one. The
 * `db:*`, `jobs:work`, `schedule:list`, `routes:list` and `prerender` commands load the app the way its dev server does: the app's
 * own Vite with its `vite.config.ts`, so the discovered Layer Files (`virtual:sleek/server-app`) and the page table
 * (`virtual:sleekstack/routes`) are the ones the app runs with. Exit codes are those of `check.ts`.
 */

import * as fs from 'node:fs'
import { createRequire } from 'node:module'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createJiti } from 'jiti'

export interface Io {
  readonly cwd: string
  readonly out: (s: string) => void
  readonly err: (s: string) => void
  /** Resolves when the process is asked to stop (Ctrl-C), for `jobs:work`. */
  readonly stopped?: Promise<void>
  /** What `shell` reads; standard input by default. */
  readonly input?: NodeJS.ReadableStream
}

const stdio = (): Io => ({
  cwd: process.cwd(),
  out: (s) => process.stdout.write(s + '\n'),
  err: (s) => process.stderr.write(s + '\n'),
  stopped: new Promise((resolve) => {
    process.once('SIGINT', resolve)
    process.once('SIGTERM', resolve)
  }),
})

export const USAGE = `Make (writes a file; never overwrites one):
  make:page <path>                  app/<path>/page.tsx
  make:route <path>                 app/<path>/route.ts, a Controller
  make:rpc <name>                   server/<name>.rpc.ts, an RPC File
  make:module <name>                modules/<name>/index.ts and domain/record.ts
  make:migration <name> [--dir d] [--models f] [--rename t[.c]=new]...   <d>/<next id>_<name>.ts
                                    (d: modules/shared/services/migrations): the DDL of the changes to the Models of
                                    <f> (modules/shared/models.ts) since <d>/models.json (rewritten), with its \`down\`,
                                    else a hand-written stub. --rename names a renamed table or column
  make:migration --check            Exits 1 when the Models changed without a Migration; writes nothing
  make:job <module>/<Name>          modules/<module>/services/<name>.ts and its .layer.ts handler
  make:mail <module>/<Name>         modules/<module>/services/<name>.tsx
  make:listener <module>/<name> <Event>   modules/<module>/services/<name>.layer.ts
App (load the app through its Vite config):
  run <command> [args...]           Runs a command server.ts exports in \`commands\`, in the app's runtime
  commands                          The commands server.ts exports, with their summaries
  shell                             A REPL with \`run(effect)\` in the app's runtime and \`load(id)\` for its modules
  db:export <table>                 Prints the table's rows as a JSON array
  db:load <table> <file>            Inserts the rows of a JSON array file, all or none
  db:migrate                        Runs the migrations not yet run
  db:status [--db f]                Each migration of <f> (modules/shared/services/db.ts), applied or pending
  db:rollback [--db f]              Runs the last applied migration's \`down\` and marks it pending
  db:seed                           Runs the seeders server.ts exports as \`seeders\`, each once
  db:fresh [--seed] [--force]       Drops every table, migrates (and seeds); refused in production without --force
  jobs:work                         Runs the job worker and schedules until Ctrl-C
  schedule:list                     The schedules and when each runs next
  routes:list                       The pages and Controllers, in match order
  prerender [origin]                Renders the pages' staticParams paths into server.ts's page cache
Build:
  export --origin <origin> --out <new-directory> <path>...  Export selected public Pages as JSON-reported directory indexes
  build                             dist/client (the browser build) and dist/server/index.js, a standalone Node server
                                    of server.ts: \`node dist/server/index.js\` listens on PORT (default 3000)
                                    For separate Jobs, set SLEEK_JOBS_WORKER=false on web and run node dist/server/worker.js
                                    Set SLEEK_PUBLIC_ORIGIN when a reverse proxy terminates HTTPS.`

const kebab = (s: string) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase()
const pascal = (s: string) => kebab(s).replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase())
const camel = (s: string) => pascal(s).replace(/^\w/, (c) => c.toLowerCase())
const words = (s: string) => kebab(s).replace(/-/g, ' ')

/** Writes the files (path relative to `cwd`) unless one exists: 0, else 1 naming it. */
const write = (io: Io, files: ReadonlyArray<readonly [string, string]>): number => {
  const taken = files.find(([file]) => fs.existsSync(path.join(io.cwd, file)))
  if (taken) {
    io.err(`${taken[0]} already exists`)
    return 1
  }
  for (const [file, content] of files) {
    fs.mkdirSync(path.dirname(path.join(io.cwd, file)), { recursive: true })
    fs.writeFileSync(path.join(io.cwd, file), content)
    io.out(`created ${file}`)
  }
  return 0
}

/** `<module>/<name>`, split; undefined when malformed. */
const inModule = (arg: string | undefined) => {
  const m = /^([a-z][\w-]*)\/(\w[\w-]*)$/.exec(arg ?? '')
  return m ? { module: m[1]!, name: m[2]! } : undefined
}

const routePath = (arg: string | undefined) => (arg ?? '').replace(/^\/+|\/+$/g, '')

/** The `make:*` templates by command: the files to write, or a usage message. */
type Files = ReadonlyArray<readonly [string, string]>
const MAKE: Record<string, (args: readonly string[], io: Io) => Files | string | Promise<Files | string>> = {
  'make:page': ([arg]) => {
    const route = routePath(arg)
    if (!route) return 'make:page <path>'
    return [
      [
        `app/${route}/page.tsx`,
        `/** The /${route} page. */
const Page = () => (
  <div class="container page">
    <h1>${pascal(
      route
        .split('/')
        .pop()!
        .replace(/[[\]().]/g, ''),
    )}</h1>
  </div>
)

export default Page
`,
      ],
    ]
  },
  'make:route': ([arg]) => {
    const route = routePath(arg)
    if (!route) return 'make:route <path>'
    return [
      [
        `app/${route}/route.ts`,
        `import { Controller, type Gen } from '@sleekstack/start'

export default class extends Controller() {
  *GET(): Gen<{ readonly ok: boolean }> {
    return { ok: true }
  }
}
`,
      ],
    ]
  },
  'make:rpc': ([arg]) => {
    if (!arg || !/^\w[\w-]*$/.test(arg)) return 'make:rpc <name>'
    return [
      [
        `server/${kebab(arg)}.rpc.ts`,
        `import { Effect } from 'effect'

/** Each exported function is a method the browser calls through \`${pascal(arg)}\` from \`virtual:sleek/rpc\`. */
export const hello = (input: { readonly name: string }): Effect.Effect<string> => Effect.succeed(\`Hello, \${input.name}\`)
`,
      ],
    ]
  },
  'make:module': ([arg]) => {
    if (!arg || !/^[a-z][\w-]*$/.test(arg)) return 'make:module <name>'
    const name = pascal(arg)
    return [
      [
        `modules/${arg}/index.ts`,
        `/** The ${words(arg)} module: what other modules and the pages may import. */\nexport * from './domain/record'\n`,
      ],
      [
        `modules/${arg}/domain/record.ts`,
        `import { Schema } from 'effect'

/** A ${words(arg)} record. */
export const ${name} = Schema.Struct({ id: Schema.Number })
export type ${name} = typeof ${name}.Type
`,
      ],
    ]
  },
  'make:migration': async (args, io) => {
    const [arg] = args
    if (!arg || !/^\w[\w-]*$/.test(arg))
      return 'make:migration <name> [--dir <dir>] [--models <file>] [--rename <table>[.<column>]=<new name>]...'
    const option = (name: string) => {
      const at = args.indexOf(name)
      return at >= 0 ? args[at + 1] : undefined
    }
    const renames: Record<string, string> = {}
    for (const [i, flag] of args.entries()) {
      if (flag !== '--rename') continue
      const [from, to] = (args[i + 1] ?? '').split('=')
      if (!from || !to) return 'make:migration <name> --rename <table>[.<column>]=<new name>'
      renames[from] = to
    }
    const dir = option('--dir') ?? 'modules/shared/services/migrations'
    const ids = fs.existsSync(path.join(io.cwd, dir))
      ? fs
          .readdirSync(path.join(io.cwd, dir))
          .map((f) => Number.parseInt(f, 10))
          .filter((n) => !Number.isNaN(n))
      : []
    const id = String(Math.max(0, ...ids) + 1).padStart(4, '0')
    const migration = `${id}_${kebab(arg).replace(/-/g, '_')}`
    const file = `${dir}/${migration}.ts`
    const summary = words(arg)[0]!.toUpperCase() + words(arg).slice(1)
    const handWritten = [
      [
        file,
        `import { Db } from '@sleekstack/db'
import { Effect } from 'effect'

/** ${summary}: runs once per database. Replace the failure with its statements. */
export default Effect.flatMap(Db, (_sql) => Effect.die(new Error('${migration}: not written yet')))
`,
      ],
    ] as const
    const modelsFile = path.join(io.cwd, option('--models') ?? 'modules/shared/models.ts')
    if (!fs.existsSync(modelsFile)) return handWritten

    // The Models and the diff load as the app resolves them.
    const app = createJiti(path.join(io.cwd, 'package.json'), { moduleCache: false })
    const { models } = await app.import<{ models?: object }>(modelsFile)
    if (!models) return `make:migration <name>: ${path.relative(io.cwd, modelsFile)} exports no \`models\``
    const { migrationOf, snapshotOf } = await app.import<{
      snapshotOf: (models: object) => object
      migrationOf: (
        before: object,
        after: object,
        options?: { renames?: Record<string, string> },
      ) => Record<'pg' | 'sqlite' | 'byHand', string[]> | undefined
    }>('@sleekstack/model/migrations')
    const after = snapshotOf(models)
    const stored = path.join(io.cwd, dir, 'models.json')
    const save = () => {
      fs.mkdirSync(path.dirname(stored), { recursive: true })
      fs.writeFileSync(stored, JSON.stringify(after, null, 2) + '\n')
    }
    if (!fs.existsSync(stored) && ids.length) {
      save()
      io.out(`recorded the Models in ${dir}/models.json as the baseline: the migrations there already make them`)
      return []
    }
    const before = fs.existsSync(stored) ? JSON.parse(fs.readFileSync(stored, 'utf8')) : {}
    const plan = migrationOf(before, after, { renames })
    if (!plan) return handWritten
    // Undoing applies the renames backwards, last first.
    const back = Object.fromEntries(
      Object.entries(renames)
        .reverse()
        .map(([from, to]) => {
          const dot = from.indexOf('.')
          return dot < 0 ? [to, from] : [`${from.slice(0, dot)}.${to}`, from.slice(dot + 1)]
        }),
    )
    const undo = migrationOf(after, before, { renames: back })!
    save()
    io.out(`updated ${dir}/models.json`)
    const list = (statements: ReadonlyArray<string>) =>
      statements.map((statement) => `      ${JSON.stringify(statement)},`).join('\n')
    const body = (plan: Record<'pg' | 'sqlite' | 'byHand', string[]>, what: string) => {
      const byHand = plan.byHand.length
        ? `  // Write these by hand, then delete the failure:\n${plan.byHand.map((change) => `  // - ${change}\n`).join('')}  throw new Error('${what}: has changes to write by hand')\n`
        : ''
      return `${byHand}  const sql = yield* Db
  const statements = sql.onDialectOrElse({
    pg: () => [
${list(plan.pg)}
    ],
    orElse: () => [
${list(plan.sqlite)}
    ],
  })
  for (const statement of statements) yield* sql.unsafe(statement)`
    }
    return [
      [
        file,
        `import { Db } from '@sleekstack/db'

/** ${summary}: written by \`sleekstack make:migration\` from the Models' changes. */
export default function* () {
${body(plan, migration)}
}

/** Undoes it, for \`sleekstack db:rollback\`: a dropped table or column comes back empty. */
export function* down() {
${body(undo, `${migration} down`)}
}
`,
      ],
    ]
  },
  'make:job': ([arg]) => {
    const m = inModule(arg)
    if (!m) return 'make:job <module>/<Name>'
    const [Name, run, file] = [pascal(m.name), camel(m.name), kebab(m.name)]
    return [
      [
        `modules/${m.module}/services/${file}.ts`,
        `import { Effect, Schema } from 'effect'

/** ${Name}: queued with \`dispatch(new ${Name}({}))\`; its fields are the job's input. */
export class ${Name} extends Schema.TaggedClass<${Name}>()('${Name}', {}) {}

/** Runs one \`${Name}\`. A failure is retried with backoff. */
export const ${run} = (_job: ${Name}) => Effect.void
`,
      ],
      [
        `modules/${m.module}/services/${file}.layer.ts`,
        `import { handle } from '@sleekstack/jobs'
import { ${Name}, ${run} } from './${file}'

/** The worker runs each queued \`${Name}\`. */
export default handle(${Name}, ${run})
`,
      ],
    ]
  },
  'make:mail': ([arg]) => {
    const m = inModule(arg)
    if (!m) return 'make:mail <module>/<Name>'
    const Name = pascal(m.name)
    return [
      [
        `modules/${m.module}/services/${kebab(m.name)}.tsx`,
        `import { send } from '@sleekstack/mail'

const ${Name} = (props: { readonly name: string }) => (
  <div>
    <p>Hello, {props.name}.</p>
  </div>
)

/** Sends the ${words(m.name)} mail to \`to\`. */
export const send${Name} = (to: string, name: string) =>
  send({ to, subject: '${words(m.name)[0]!.toUpperCase() + words(m.name).slice(1)}', body: <${Name} name={name} /> })
`,
      ],
    ]
  },
  'make:listener': ([arg, event]) => {
    const m = inModule(arg)
    if (!m || !event || !/^[A-Z]\w*$/.test(event)) return 'make:listener <module>/<name> <Event>'
    return [
      [
        `modules/${m.module}/services/${kebab(m.name)}.layer.ts`,
        `import { listen } from '@sleekstack/events'
import { Effect } from 'effect'
import { ${event} } from '..'

/** On each \`${event}\`: runs in the publisher's request, so queue slow work with \`dispatch\`. */
export default listen(${event}, (_event) => Effect.void)
`,
      ],
    ]
  },
}

/** The app's server, loaded through its own Vite: the Layer Files, and modules as the app resolves them. */
interface App {
  readonly load: (id: string) => Promise<any>
  /** Builds the app's Layer Files, runs `use` with a runtime over them, then disposes it. */
  readonly withRuntime: <A>(use: (run: (effect: unknown) => Promise<any>) => Promise<A>) => Promise<A>
  readonly close: () => Promise<void>
}

const loadApp = async (cwd: string): Promise<App> => {
  const require = createRequire(path.join(cwd, 'package.json'))
  const vite = await import(pathToFileURL(require.resolve('vite')).href)
  const server = await vite.createServer({
    root: cwd,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
  })
  const load = (id: string) => server.ssrLoadModule(id)
  return {
    load,
    withRuntime: async (use) => {
      const { ManagedRuntime, Layer } = await load('effect')
      const app = (await load('virtual:sleek/server-app')).default
      const runtime = ManagedRuntime.make(app.layer ?? Layer.empty)
      try {
        await runtime.context()
        return await use((effect) => runtime.runPromise(effect))
      } finally {
        await runtime.dispose()
      }
    },
    close: () => server.close(),
  }
}

/** The app commands' names: `main` takes these. */
export const APP_COMMANDS = [
  'run',
  'commands',
  'shell',
  'db:export',
  'db:load',
  'db:migrate',
  'db:status',
  'db:rollback',
  'db:seed',
  'db:fresh',
  'jobs:work',
  'schedule:list',
  'routes:list',
  'prerender',
]

const runApp = async (command: string, args: readonly string[], io: Io): Promise<number> => {
  // Only `jobs:work` runs the worker and the schedules; the other commands build the app without them.
  process.env.SLEEK_JOBS_WORKER = command === 'jobs:work' ? 'true' : 'false'
  if (command === 'db:fresh' && process.env.NODE_ENV === 'production' && !args.includes('--force')) {
    io.err('db:fresh drops every table: refused with NODE_ENV=production unless --force is given')
    return 1
  }
  // The status and the rollback read the database as it is, so building it runs no Migration.
  const migrate = process.env.SLEEK_DB_MIGRATE
  if (command === 'db:status' || command === 'db:rollback') process.env.SLEEK_DB_MIGRATE = 'false'
  const app = await loadApp(io.cwd)
  try {
    const { Effect } = await app.load('effect')
    const db = () => app.load('@sleekstack/db')
    const seed = async () => {
      const { seeders } = await app.load('/server.ts')
      if (!seeders) {
        io.err('server.ts exports no `seeders`')
        return 1
      }
      const { seed } = await db()
      const ran: string[] = await app.withRuntime((run) => run(seed(seeders)))
      io.out(ran.length ? `seeded ${ran.join(', ')}` : 'nothing to seed')
      return 0
    }
    const migrationsOf = async () => {
      const at = args.indexOf('--db')
      const file = at >= 0 ? args[at + 1] : 'modules/shared/services/db.ts'
      const { migrations, downs } = await app.load(`/${file}`)
      return { migrations: migrations ?? {}, downs: downs ?? {} }
    }
    const commandsOf = async () => {
      const { commands } = await app.load('/server.ts')
      return (commands ?? {}) as Record<
        string,
        { readonly summary: string; readonly run: (args: ReadonlyArray<string>) => unknown }
      >
    }
    const message = (error: unknown) => {
      const text = error instanceof Error ? error.message : String(error)
      return text.split('\n')[0]!
    }
    const table = (name: string | undefined) => (name && /^[a-z_][a-z0-9_]*$/.test(name) ? name : undefined)
    switch (command) {
      case 'commands': {
        const commands = await commandsOf()
        if (!Object.keys(commands).length) io.out('server.ts exports no `commands`')
        for (const [name, c] of Object.entries(commands)) io.out(`${name}  ${c.summary}`)
        return 0
      }
      case 'run': {
        const [name, ...rest] = args
        const commands = await commandsOf()
        const found = name === undefined ? undefined : commands[name]
        if (!found) {
          io.err(
            `run <command>: one of ${Object.keys(commands).join(', ') || 'none (server.ts exports no `commands`)'}`,
          )
          return 2
        }
        try {
          const out = await app.withRuntime((run) => run(found.run(rest)))
          if (typeof out === 'string') io.out(out)
          return 0
        } catch (error) {
          io.err(`${name}: ${message(error)}`)
          return 1
        }
      }
      case 'shell': {
        const repl = await import('node:repl')
        const { Writable } = await import('node:stream')
        await app.withRuntime(async (run) => {
          let line = ''
          const output = new Writable({
            write(chunk, _, done) {
              const lines = (line + String(chunk)).split('\n')
              line = lines.pop()!
              for (const text of lines) io.out(text)
              done()
            },
          })
          const shell = repl.start({ prompt: '> ', input: io.input ?? process.stdin, output, terminal: false })
          Object.assign(shell.context, { run, load: app.load, Effect })
          await new Promise<void>((resolve) => shell.once('exit', resolve))
          if (line) io.out(line)
        })
        return 0
      }
      case 'db:export': {
        const name = table(args[0])
        if (!name) {
          io.err('db:export <table>')
          return 2
        }
        const { Db } = await db()
        try {
          const rows = await app.withRuntime((run) =>
            run(Effect.flatMap(Db, (sql: any) => sql`SELECT * FROM ${sql(name)}`)),
          )
          io.out(JSON.stringify(rows, null, 2))
          return 0
        } catch (error) {
          io.err(`db:export: ${message(error)}`)
          return 1
        }
      }
      case 'db:load': {
        const name = table(args[0])
        const file = args[1]
        if (!name || !file) {
          io.err('db:load <table> <file>')
          return 2
        }
        const rows: Array<Record<string, unknown>> = JSON.parse(fs.readFileSync(path.resolve(io.cwd, file), 'utf8'))
        // JSON columns are bound as text, which SQLite stores and Postgres casts.
        const values = rows.map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([k, v]) => [k, v !== null && typeof v === 'object' ? JSON.stringify(v) : v]),
          ),
        )
        const { Db, isPostgres } = await db()
        try {
          await app.withRuntime((run) =>
            run(
              Effect.flatMap(Db, (sql: any) =>
                sql.withTransaction(
                  Effect.gen(function* () {
                    for (const row of values) yield* sql`INSERT INTO ${sql(name)} ${sql.insert(row)}`
                    // Rows keep their ids, so a Postgres identity continues after the largest.
                    if (isPostgres(sql) && values.some((row) => 'id' in row))
                      yield* sql.unsafe(
                        `SELECT setval(pg_get_serial_sequence('"${name}"', 'id'), (SELECT max(id) FROM "${name}"))`,
                      )
                  }),
                ),
              ),
            ),
          )
          io.out(`loaded ${values.length} rows into ${name}`)
          return 0
        } catch (error) {
          io.err(`db:load: ${message(error)}`)
          return 1
        }
      }
      case 'db:status': {
        const { migrations } = await migrationsOf()
        const { migrationStatus } = await db()
        const list: ReadonlyArray<{ id: string; applied: boolean }> = await app.withRuntime((run) =>
          run(migrationStatus(migrations)),
        )
        for (const m of list) io.out(`${m.applied ? 'applied' : 'pending'}  ${m.id}`)
        return 0
      }
      case 'db:rollback': {
        const { migrations, downs } = await migrationsOf()
        const { rollback } = await db()
        try {
          const id: string | undefined = await app.withRuntime((run) => run(rollback(migrations, downs)))
          io.out(id ? `rolled back ${id}` : 'no Migration to roll back')
          return 0
        } catch (error) {
          io.err(`db:rollback: ${error instanceof Error ? error.message : String(error)}`)
          return 1
        }
      }
      case 'db:migrate':
        await app.withRuntime(async () => undefined)
        io.out('migrated')
        return 0
      case 'db:seed':
        return await seed()
      case 'db:fresh': {
        const { dropAllTables } = await db()
        await app.withRuntime((run) => run(dropAllTables))
        await app.withRuntime(async () => undefined)
        io.out('dropped every table and migrated')
        return args.includes('--seed') ? await seed() : 0
      }
      case 'jobs:work':
        await app.withRuntime(async () => {
          io.out('working jobs and schedules: Ctrl-C to stop')
          await (io.stopped ?? new Promise(() => {}))
        })
        return 0
      case 'schedule:list': {
        const { Jobs } = await app.load('@sleekstack/jobs')
        const { Cron } = await app.load('effect')
        const list: ReadonlyArray<{ name: string; cron: unknown; job: { _tag: string } }> = await app.withRuntime(
          (run) => run(Effect.flatMap(Jobs, (jobs: any) => jobs.schedules)),
        )
        if (!list.length) io.out('no schedules')
        for (const s of list) io.out(`${s.name}  next ${Cron.next(s.cron).toISOString()}`)
        return 0
      }
      case 'prerender': {
        const { app: server } = await app.load('/server.ts')
        try {
          const report: readonly { path: string; status: 'stored' | 'failed'; reason?: string }[] | undefined =
            await server.prerenderReport?.(args[0])
          const paths: readonly string[] = report
            ? report.filter((item) => item.status === 'stored').map((item) => item.path)
            : await server.prerender(args[0])
          const failed = report?.filter((item) => item.status === 'failed') ?? []
          if (paths.length) io.out(`prerendered ${paths.join(', ')}`)
          else if (!failed.length) io.out('nothing to prerender')
          for (const item of failed) io.err(`${item.path}: ${item.reason}`)
          return failed.length ? 1 : 0
        } catch {
          io.err('Prerender failed. Check the origin, page cache and staticParams.')
          return 1
        }
      }
      case 'routes:list': {
        const { table } = await app.load('virtual:sleekstack/routes')
        const { controllers } = (await app.load('virtual:sleek/server-app')).default
        for (const pattern of Object.values<string>(table ?? {})) io.out(`PAGE  ${pattern}`)
        for (const c of controllers as ReadonlyArray<{ pattern: string; methods: object }>)
          io.out(`${Object.keys(c.methods).join(',')}  ${c.pattern}`)
        return 0
      }
    }
    return 2
  } catch (error) {
    if (!(
      error instanceof Error &&
      '_tag' in error &&
      error._tag === 'PublicValueError' &&
      'key' in error &&
      'reason' in error
    ))
      throw error
    io.err(`${error.key}: ${error.reason}`)
    return 1
  } finally {
    if (migrate === undefined) delete process.env.SLEEK_DB_MIGRATE
    else process.env.SLEEK_DB_MIGRATE = migrate
    await app.close()
  }
}

const NODE_ENTRY = 'virtual:sleek/node-entry'
const EXPORT_ENTRY = 'virtual:sleek/export-entry'
const WORKER_ENTRY = 'virtual:sleek/worker-entry'

const workerSource = `import { Layer, ManagedRuntime } from 'effect'
process.env.SLEEK_JOBS_WORKER = 'true'

async function work() {
  const { default: app } = await import('virtual:sleek/server-app')
  const runtime = ManagedRuntime.make(app.layer ?? Layer.empty)
  // Neither a pending Promise nor a signal listener keeps Node running while idle.
  const idle = setInterval(() => {}, 2 ** 30)
  let stop
  const stopped = new Promise(resolve => { stop = resolve })
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  try {
    await runtime.context()
    console.log('Worker ready')
    await stopped
  } finally {
    clearInterval(idle)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    await runtime.dispose()
  }
}
work().catch((error) => {
  console.error(error?._tag === 'PublicValueError' ? error.key + ': ' + error.reason : 'Worker failed')
  process.exitCode = 1
})
`

/**
 * The browser build into `dist/client`, then `server.ts` and everything it imports bundled into `dist/server/index.js`,
 * which serves it with `serve` of `@sleekstack/start/node` over `dist/client`. The packages the app lists in
 * `dependencies` stay imports, read from its `node_modules` at run time (native ones, like `sharp`, must be listed);
 * the rest, its workspace packages and their dependencies included, is bundled.
 */
const build = async (io: Io): Promise<number> => {
  const require = createRequire(path.join(io.cwd, 'package.json'))
  const vite = await import(pathToFileURL(require.resolve('vite')).href)
  const pkg = JSON.parse(fs.readFileSync(path.join(io.cwd, 'package.json'), 'utf8'))
  const listed = Object.entries<string>(pkg.dependencies ?? {})
    .filter(([, version]) => !version.startsWith('workspace:'))
    .map(([name]) => name)
  const dist = path.join(io.cwd, 'dist')
  process.env.NODE_ENV = 'production'
  await vite.build({ root: io.cwd, logLevel: 'warn', build: { outDir: path.join(dist, 'client'), emptyOutDir: true } })
  const serverTs = JSON.stringify(path.join(io.cwd, 'server.ts'))
  await vite.build({
    root: io.cwd,
    logLevel: 'warn',
    plugins: [
      {
        name: 'sleekstack:node-entry',
        resolveId: (id: string) =>
          id === NODE_ENTRY || id === WORKER_ENTRY || id === EXPORT_ENTRY ? `\0${id}` : undefined,
        load: (id: string) => {
          if (id === `\0${WORKER_ENTRY}`) return workerSource
          if (id === `\0${EXPORT_ENTRY}`) {
            const template = fs.readFileSync(path.join(dist, 'client/index.html'), 'utf8')
            return `export { app } from ${serverTs}
export { inDocument } from '@sleekstack/start/node'
export const document = ${JSON.stringify(template)}`
          }
          if (id !== `\0${NODE_ENTRY}`) return
          return `import { serve } from '@sleekstack/start/node'
import(${serverTs}).then(({ app }) => {
  if (app.localeDomains && process.env.SLEEK_PUBLIC_ORIGIN) {
    console.error('SLEEK_PUBLIC_ORIGIN: conflicting-origin')
    process.exitCode = 1
    return
  }
  const server = serve(app, {
    client: new URL('../client/', import.meta.url),
    publicOrigin: process.env.SLEEK_PUBLIC_ORIGIN || undefined,
  })
  server.on('listening', () => console.log('listening on', server.address()))
}).catch((error) => {
  if (error?._tag !== 'PublicValueError') throw error
  console.error(error.key + ': ' + error.reason)
  process.exitCode = 1
})
`
        },
      },
    ],
    ssr: { noExternal: true, external: listed },
    build: {
      ssr: true,
      copyPublicDir: false,
      outDir: path.join(dist, 'server'),
      emptyOutDir: true,
      rollupOptions: {
        input: { index: NODE_ENTRY, worker: WORKER_ENTRY, export: EXPORT_ENTRY },
        output: { entryFileNames: '[name].js' },
      },
    },
  })
  io.out(
    'built dist/client and dist/server: node dist/server/index.js (optional separate Worker: node dist/server/worker.js)',
  )
  return 0
}

/**
 * `make:migration --check`: 0 when the Models match the stored snapshot, else 1 naming what a Migration would change,
 * so CI fails on a Model changed without its Migration. It writes nothing.
 */
const checkMigrations = async (args: readonly string[], io: Io): Promise<number> => {
  const option = (name: string) => {
    const at = args.indexOf(name)
    return at >= 0 ? args[at + 1] : undefined
  }
  const dir = option('--dir') ?? 'modules/shared/services/migrations'
  const modelsFile = path.join(io.cwd, option('--models') ?? 'modules/shared/models.ts')
  const stored = path.join(io.cwd, dir, 'models.json')
  if (!fs.existsSync(modelsFile) || !fs.existsSync(stored)) {
    io.err(`make:migration --check: needs ${path.relative(io.cwd, modelsFile)} and ${dir}/models.json`)
    return 2
  }
  const app = createJiti(path.join(io.cwd, 'package.json'), { moduleCache: false })
  const { models } = await app.import<{ models?: object }>(modelsFile)
  const { migrationOf, snapshotOf } = await app.import<{
    snapshotOf: (models: object) => object
    migrationOf: (before: object, after: object) => Record<'pg' | 'sqlite' | 'byHand', string[]> | undefined
  }>('@sleekstack/model/migrations')
  const plan = migrationOf(JSON.parse(fs.readFileSync(stored, 'utf8')), snapshotOf(models ?? {}))
  if (!plan) {
    io.out('the Models match their Migrations')
    return 0
  }
  io.err('the Models changed without a Migration: run `sleekstack make:migration <name>`')
  for (const change of [...plan.sqlite, ...plan.byHand]) io.err(`  ${change}`)
  return 1
}

/** Runs `argv` (a `make:*` or app command): the exit code. */
export async function main(argv: readonly string[], io: Io = stdio()): Promise<number> {
  const [command, ...args] = argv
  if (command === 'make:migration' && args.includes('--check')) return checkMigrations(args, io)
  const make = MAKE[command ?? '']
  if (make) {
    const files = await make(args, io)
    if (typeof files === 'string') {
      io.err(`Usage: sleekstack ${files}`)
      return 2
    }
    return write(io, files)
  }
  if (command && APP_COMMANDS.includes(command)) return runApp(command, args, io)
  if (command === 'build') return build(io)
  if (command === 'export') {
    try {
      process.env.NODE_ENV = 'production'
      process.env.SLEEK_JOBS_WORKER = 'false'
      process.env.LOG_LEVEL = 'none'
      const { selection, exportBuild } = await import('./export')
      const results = await exportBuild(selection(io.cwd, args))
      io.out(JSON.stringify({ results }))
      return results.every((r) => r.status === 'complete') ? 0 : 1
    } catch {
      io.err('Export failed. Check the production build, configured origin, paths and new output directory.')
      return 2
    }
  }
  io.err(USAGE)
  return 2
}
