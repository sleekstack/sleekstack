# Feature Specification: Process runtime

**Feature Branch**: not created
**Created**: 2026-12-24
**Status**: Approved 2026-12-24. Planning then changed four points, marked *(revised)*; see the [plan](plan.md)
**Input**: "Plan for a runtime for Effect applications", narrowed by the maintainer to the process runtime of a SleekStack app: web, Worker and CLI.
**Dependencies**: None. Extends 2.15 (Standalone server) and 8.6 ([separate Worker](../023-separate-worker/spec.md)).

## Objective

`@sleekstack/runtime` runs an app's requests, but nothing owns the process around them. Three places build a runtime (`configureRuntime`, the generated Worker entry, the CLI's `withRuntime`), and each starts and stops its own way. The operator pays for it on every deploy. After this feature one implementation starts and stops all three.

## Current behavior

Measured on 2026-12-24 with Node 22.20.0, SQLite and the built Conduit of 2026-12-21. The source at `3918e883` has no signal handling in the web entry either.

| Situation | Today |
| --- | --- |
| `SIGTERM` to web during a registration | The connection closes with no answer. The process dies by the signal and no Layer finalizer runs |
| `SIGTERM` to web just after a traced request | No spans are exported |
| Web started, no request yet | No database, no Worker and no Schedules. They start with the first request |
| Web started without `CONDUIT_SECRET` | It listens and answers 500 to `/` and `/healthz` |
| Runtime disposed while a Job runs, as the Worker does on `SIGTERM` | The Mailer closes before the Job is interrupted. The Job has used one attempt and stays reserved for 300 seconds |
| Ctrl-C during `db:status` or `schedule:list` | Ignored. Only `jobs:work` reads the signal |
| Three Workers started together on a new SQLite file, five rounds | 13 of 15 fail to start. SQLite answers `database is locked` at once, since the driver sets no wait |

## Clarifications

### Session 2026-12-24

The maintainer chose the first answer and approved the rest with the spec. *(revised)* marks what planning changed afterwards.

- Q: What is the runtime? → A: The process runtime of a SleekStack app, not a standalone product, a workflow engine or a JavaScript engine.
- Q: Which package owns it? → A: `@sleekstack/runtime`, which already holds the runtime and its running calls. No new package and no new external dependency: Layer scopes run the finalizers. *(revised)* Effect's `Runtime.makeRunMain` is not used. It returns nothing, while a CLI command must return its exit code to `bin/cli.js`, and it logs the whole failure, which may hold configured values.
- Q: In what order does a process stop? → A: First it takes no new work: the listener closes and the Worker claims no Job. Then what is running finishes. *(revised)* Schedules keep queueing until the Layers close, since a tick no Worker queues is lost. Only then do the Layers close, so running work never loses a service it uses.
- Q: How long may running work take? → A: 8 seconds in total by default, since `docker stop` kills after 10. `SLEEK_STOP_TIMEOUT` (in seconds) changes it. *(revised)* Finalizers get one second more, so work that uses the whole limit still leaves time to close the database and send spans.
- Q: What about event streams, which never finish? → A: They end as soon as stopping starts. The browser's `EventSource` reconnects by itself.
- Q: What happens to a Job that outlasts the limit? → A: It is interrupted and returned to the queue, due at once, with its attempt given back. It may then repeat work it had half done, as it can today after the reservation expires.
- Q: May a startup failure name the missing setting? → A: Yes, its name and never its value. Conduit's Worker test, which forbids `CONDUIT_SECRET` in the log, changes with it.
- Q: Does web exit when the database is only unreachable at startup? → A: Yes, with 1. The host restarts it, and the deploy guide says a restart policy is needed.
- Q: May several processes start together on a new SQLite database? → A: *(revised)* Yes. Web now opens the database at startup, so web and a Worker started together would meet the failure measured above. The SQLite driver waits for a lock instead.
- Q: Do the dev server and custom Node entries change? → A: The dev server still builds on the first request. `serve` still returns the Node server and handles no signals. A custom entry opts in with one call, the same one the generated entry uses.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Deploy without dropping work (Priority: P1)

As an operator, I want to replace a running Conduit without failing a visitor's request or delaying a Job.

**Why this priority**: Every deploy and restart hits it.

**Independent Test**: Send half of a registration to the built web server, send `SIGTERM`, then send the rest.

**Acceptance Scenarios**:

1. **Given** a registration in progress, **when** web gets `SIGTERM`, **then** Ada gets her complete answer, a new connection is refused and the process exits 0.
2. **Given** a welcome Mail being sent, **when** web or the Worker gets `SIGTERM`, **then** the Mail is sent once, its Job is gone and the process exits 0.
3. **Given** a signed-in reader with an open bell, **when** web gets `SIGTERM`, **then** the open stream does not hold the process, and the bell reconnects to the next one.

### User Story 2 - Fail at startup, not at the first visitor (Priority: P1)

As an operator, I want a misconfigured Conduit to refuse to start, and a healthy one to work before anyone visits.

**Why this priority**: Today a broken release looks started, and a quiet site runs no Jobs after a restart.

**Independent Test**: Start web without `CONDUIT_SECRET`. Then start it correctly over a database with one queued welcome Mail and send no request.

**Acceptance Scenarios**:

1. **Given** no `CONDUIT_SECRET`, **when** web starts, **then** it never listens and exits 1.
2. **Given** a queued welcome Mail, **when** web starts and nobody visits, **then** the Mail is sent.

### User Story 3 - Stop a command with one Ctrl-C (Priority: P2)

As a developer, I want Ctrl-C to stop any app command and close what it opened.

**Independent Test**: Press Ctrl-C once while an app command runs.

**Acceptance Scenarios**:

1. **Given** a running app command, **when** the developer presses Ctrl-C once, **then** its Effect is interrupted, its Layers close and it exits 130.
2. **Given** `jobs:work`, **when** the developer presses Ctrl-C, **then** it stops as the built Worker does and exits 0.

### Edge Cases

- A second `SIGTERM` or Ctrl-C ends the process at once.
- A signal during startup cancels it and closes the Layers already built.
- A finalizer that fails or hangs is reported and cannot hold the process more than a second past the limit.
- A kept-alive connection closes after its last answer. In a plain Node 22 server, one held `server.close()` for 6.4 seconds.
- `after` work already handed over counts as running work.

## Requirements *(mandatory)*

- **FR-001**: The Standalone server MUST build its Layers before it listens. If a Layer fails, it MUST log the failure, naming a missing or invalid setting but no configured value, and exit 1.
- **FR-002**: On `SIGTERM` or `SIGINT`, a process MUST take no new requests or Jobs, wait for running work, then close its Layers. Schedules MUST keep queueing their ticks until the Layers close.
- **FR-003**: Running work MUST include requests with their streamed bodies, After-work, Shared page refreshes and the current Job. Its services MUST stay open until it ends.
- **FR-004**: Event streams MUST end when stopping starts.
- **FR-005**: At the limit, a process MUST interrupt what still runs, log how much was cut off and exit 1. An interrupted Job MUST return to the queue, due at once, with its attempts as they were before the claim.
- **FR-006**: The Standalone server, the built Worker and the CLI's app commands MUST start and stop through `@sleekstack/runtime`, and the Worker entry's and the CLI's own signal handling MUST be deleted.
- **FR-007**: `serve`, `start`, `configureRuntime` and `runEffect` MUST keep their signatures and results. The dev server MUST keep building on the first request.
- **FR-008**: Processes started together on one SQLite database, new or existing, MUST all start.

## Success Criteria *(mandatory)*

Each runs against the built Conduit in `apps/realworld/test/build.test.ts` unless it says otherwise.

- **SC-001**: The half-sent registration gets its full answer after `SIGTERM`, and the process exits 0.
- **SC-002**: With one bell stream open and nothing else running, `SIGTERM` ends the process in under 2 seconds.
- **SC-003**: A Job running at `SIGTERM` finishes once, in web and in the Worker, and its Mailer is open until it does.
- **SC-004**: A Job longer than the limit is left unreserved with its attempts unchanged, and a second Worker runs it without waiting. This is a package test in `@sleekstack/jobs`.
- **SC-005**: Without `CONDUIT_SECRET`, web never logs that it listens and exits 1.
- **SC-006**: A Mail queued before a restart is sent with zero requests made.
- **SC-007**: The spans of a request made just before `SIGTERM` reach the OTLP endpoint.
- **SC-008**: The existing Worker, locale domain and page stream tests pass unchanged, except the Worker startup test, which now expects the missing setting's name.
- **SC-009**: Three processes started together on a new SQLite file all start, in five rounds of five.

## Commands

```sh
pnpm turbo run test typecheck --filter=...@sleekstack/runtime --filter=...@sleekstack/jobs
pnpm turbo run test typecheck --filter=sleekstack
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
pnpm check:packages
```

## Boundaries

- **Always**: test against real processes and signals, not only fakes. Update the deploy, jobs and CLI guides, `CONTEXT.md`, the README tables and the API reference, and add a changeset.
- **Ask first**: an external dependency, a change to an exported signature, or a change to a Job table.
- **Never**: log a configured value, or let a Layer close while work that uses it still runs inside the limit.

## Out of Scope (Deferred)

- A standalone runtime for Effect apps without `start`: no Conduit use, and Effect's `Layer.launch` covers most of it.
- Workflows and work spread over several processes: the queue in `@sleekstack/jobs` stays the one way.
- A pause between the signal and closing the listener, for load balancers that keep sending: when a deployment needs it.
- Several Jobs at a time in one Worker: a separate change to `@sleekstack/jobs`.
- Stopping the dev server cleanly: Vite owns that process.
