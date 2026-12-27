# Implementation Plan: Process runtime

Source spec: [spec.md](spec.md). Tasks: [tasks.md](tasks.md).

## Approach

An app runtime becomes a value with three operations: build its Layers, run an Effect, and stop. `configureRuntime` and `runEffect` keep working over one such value for `start`. The Worker and the CLI each make their own, so an app command that also renders a page cannot replace the runtime it runs on.

Around it, one function owns the process: it builds, reads the signals, stops within the limit and returns an exit code.

```text
signal ─┬─ web: close the listener, end event streams, wait for connections ─┐
        ├─ Jobs: claim nothing more, wait for the current Job ───────────────┼─ close the Layers ─ exit
        └─ runtime: wait for requests, After-work and page refreshes ────────┘
           (all three together, at most SLEEK_STOP_TIMEOUT)          (at most 1 s more)
```

## What each package gains

| Package | Addition | Used by |
| --- | --- | --- |
| `runtime` | `appRuntime(config)` with `build`, `run` and `stop(limit)` | `configureRuntime`, the Worker entry, the CLI |
| `runtime` | `onStop(finish)`: a Layer registers an Effect that runs when stopping starts, before any Layer closes, and is interrupted at the limit | `jobsLayer` |
| `runtime` | `runProcess(options)`: signals, startup failure message, limit and exit code | the three entries below |
| `start` | `ready()` on the app `start` returns: builds the Layers without a request | the web entry |
| `start/node` | `run(app, options)`: `ready`, then `serve`, then a drained stop. Also re-exports `appRuntime` and `runProcess` | the generated web and Worker entries, a custom entry, the CLI |
| `jobs` | A Job interrupted while it runs returns to the queue with its attempt restored | every way a Worker stops |
| `db` | The SQLite driver waits up to 5 seconds for a lock and begins transactions with `BEGIN IMMEDIATE` | every SQLite app |

Exit codes: 0 for a clean stop, 1 for a failed start or work cut off at the limit, 130 for a command stopped with Ctrl-C (143 with `SIGTERM`).

## Decisions

- **`onStop` instead of Layer order.** A Layer's finalizer runs too late for Jobs: `jobsLayer` is built before the handlers, so it closes after the Mailer they use. The hook is a `Context.Reference`, read while the Layer is built. Without an app runtime, as in a test, it does nothing. I checked that a Layer sees the reference during its build.
- **`stop` takes the listener's end as one more Effect.** The last request can arrive when no call is running, so `stop` first waits for the hooks and the listener, and only then for the running calls.
- **A second signal within half a second is the same one.** `npm start` passes on the Ctrl-C the terminal already sent to the whole process group: I measured two `SIGINT` 1 ms apart from one press. Without this, one Ctrl-C would skip the drain.
- **`runProcess` takes `serve` or `command`.** A service finishes its work when told to stop. A command is cut off at once.
- **A failed start logs `CONDUIT_SECRET: missing or invalid`**, the form the entries already use for a public value. Effect's own message is left out, since it can quote the value. Any other failure logs its tag, name or code.
- **`jobs` depends on `runtime`**, a new edge between two of our packages. `runtime` depends only on `effect`, so there is no cycle.
- **The Worker entry and the CLI import from `@sleekstack/start/node`**, because an app lists `start` in its dependencies and not `runtime`.
- **Kept-alive connections** are closed with `closeIdleConnections()` after each remaining answer. In a plain Node server this took the stop from 6.3 seconds to 0.2, and a 20 MB answer still arrived whole.
- **After-work is counted from the moment the response is returned**, not from when it starts a turn later. Otherwise a stop could fall between the two and lose it.
- **Restoring an attempt is safe for the claim check**, which compares `attempts`. The restored row has no reservation, so an older Worker whose reservation expired cannot settle it, and the next claim gets a number that Worker never held.
- **SQLite needs both changes.** Three Workers started together on a new file, five rounds each: 2 of 15 started today, 7 with the wait alone, and all 15 with the wait and `BEGIN IMMEDIATE`. Use `PRAGMA busy_timeout`, since `engines` allows Node 22.13 and the driver's own option may be newer. The page cache's test holds two connections in one thread, where such a wait can only run out, so it turns the wait off for one of them.

## Constitution check

- **I. Realworld first**: Conduit's built web server, Worker and commands show every result.
- **II. One way per job**: three ways to start and stop a process become one, in the package that already owns the runtime.
- **III. Typed Effects**: the finish work is an Effect. A failed start is read from the typed `ConfigError`, not from its message.
- **IV. Local defaults**: Node and SQLite only. One process still runs everything by default.
- **V. Private data stays private**: startup logs carry setting names, never values. Page sharing is untouched.

## Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Every request runs through the refactored `runEffect` | High | T002 changes no result, and its existing tests stay as they are. Compare `pnpm bench` before and after |
| A lock wait in `node:sqlite` blocks the whole process, for up to 5 seconds | Medium | It happens only while another process holds the write lock. Today the same case is an immediate error |
| `BEGIN IMMEDIATE` makes read-only transactions wait for writers in other processes | Low | One process already runs one query at a time |
| A host without a restart policy stays down after a failed start | Medium | The deploy guide says so. Docker needs `--restart` |
| Two processes that first start together on a new Postgres database may collide creating tables | Low | The Migrator locks its table on Postgres, but I have read that and not run it. T008 tests it on a disposable database |
| Real-process tests are slow or flaky on CI | Medium | Wait for log lines and closed sockets, not fixed delays, and set `SLEEK_STOP_TIMEOUT=1` where the limit is under test |
