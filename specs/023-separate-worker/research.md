# 023 research: separate Worker

## Built entry (FR-001, FR-004)

**Decision:** Add a second virtual SSR input to `sleekstack build`. Emit `dist/server/worker.js` alongside `index.js` with `[name].js` entry names. Keep shared chunks in the same deployment. Build the discovered Layer eagerly in the Worker only.

**Rationale and evidence:** `packages/cli/src/commands.ts` currently fixes the filename to `index.js`. Its `jobs:work` uses `virtual:sleek/server-app`, `ManagedRuntime.context()` and `dispose()` via dev Vite. Reuse that lifecycle, not Vite at runtime. `packages/start/src/start.ts` exposes fetch and prerender on Start, not a runtime. `apps/realworld/Dockerfile` already copies all of dist with production dependencies. Its HTTP health check applies only to web. The image runs as node and creates writable `/data`, but `logMailer` writes relative `./data/mail` (`packages/mail/src/mail.ts`). Ensure `/app/data` resolves to writable `/data` in the image and test preview creation.

**Alternatives considered:** A dummy HTTP request starts a website and couples work to routing. Shipping dev Vite defeats the production build. A new app file convention would duplicate Layer discovery. TanStack has no role in Node process ownership.

## Roles and restart (FR-001, FR-002)

**Decision:** Keep the existing web flag. Set it true inside the dedicated entry before dynamic import of the discovered app. Await initialization, keep the process alive even when idle, and release the runtime on termination.

**Rationale and evidence:** `apps/realworld/modules/shared/services/jobs.layer.ts` calls `jobsLayer()` without overrides. `packages/jobs/src/jobs.ts` gates both scoped loops, not dispatch or registration. Claims increment attempts and reserve rows. Settlement checks the attempt and deletes successes. `apps/realworld/modules/identity/services/welcome.layer.ts` dispatches from UserRegistered and registers the handler; `welcome.tsx` in that directory looks up the user by ID. Test Mail by subject and recipient, not total sends.

**Alternatives considered:** `runPending` on startup misses later work. An extra queue, replay log or new delivery flag would duplicate persisted state. A crash after SMTP acceptance but before settlement can still duplicate Mail. Test stops between settled attempts.

## Overlap (FR-003)

**Decision:** Keep the transaction that inserts `(name, tick)` and dispatches only on a winning insert. Use two independent Layer scopes and connections to one file under a controlled clock. Count actual inserts as well as tick claims.

**Rationale and evidence:** `packages/jobs/src/jobs.ts` uses `Cron.next` and retains claims. `apps/realworld/modules/articles/services/prune-tags-nightly.layer.ts` schedules 03:00 UTC. `apps/realworld/modules/articles/services/articles.ts` also queues cleanup on edits. Seed without delete or retag to isolate nightly work.

**Alternatives considered:** Pending Job uniqueness expires on deletion. A process lock cannot survive restart. Do not backfill ticks when no Worker was active. Use real child processes for restart and controlled time for the two-night test rather than changing the production Schedule.
