# Verify 032

Run from the repository root with Node 22, pnpm 11.1.3 and a provisioned workspace. Use one clean shell without database overrides or environment files that inject test URLs. Run serially. No candidate is needed for the baseline.

## T001: Guard every command

**Destructive:** `apps/realworld/test/postgres.test.ts` drops tables. Use only a fresh, isolated Postgres 17 service provisioned for this run, with the two databases from `.github/workflows/ci.yml`. Never use an existing local server. Confirm the service owns the local port and both databases are disposable before setting `TRIAL_DISPOSABLE_POSTGRES=yes` in this shell. A URL alone cannot prove this. Set `TEST_POSTGRES_URL` for the package and `CONDUIT_TEST_POSTGRES_URL` for Conduit. If unsure, use SQLite only.

Define these functions first. `pg_run` accepts only the local CI targets. It checks the raw path before URL normalization, decodes each name once and rejects query parameters, fragments and ambiguous paths. A failed check prevents the command from starting. Do not bypass the wrappers or print credentials.

```sh
sqlite_run() (
  export TEST_POSTGRES_URL='' CONDUIT_TEST_POSTGRES_URL=''
  "$@"
)

pg_run() (
  node -e '
    try {
      if (process.env.TRIAL_DISPOSABLE_POSTGRES !== "yes") throw Error()
      function database(raw) {
        const match = /^postgres:\/\/postgres(?::[A-Za-z0-9._~-]+)?@localhost:5432\/([^/?#]+)$/.exec(raw)
        if (!match || /\s/.test(raw)) throw Error()
        const name = decodeURIComponent(match[1])
        if (decodeURIComponent(new URL(raw).pathname) !== "/" + name) throw Error()
        return name
      }
      const db = database(process.env.TEST_POSTGRES_URL)
      const app = database(process.env.CONDUIT_TEST_POSTGRES_URL)
      if (db === app || db !== "postgres" || app !== "conduit") throw Error()
    } catch {
      console.error("Disposable Postgres preflight failed. Command blocked.")
      process.exit(1)
    }
  ' && "$@"
)
```

## Baselines (T001 and T021)

Run the SQLite block before adding the trial and after removing it. Run the Postgres block only on the confirmed disposable service. Record failures and skips. These tests do not exercise Drizzle.

```sh
sqlite_run pnpm turbo run build --filter=realworld &&
sqlite_run pnpm --filter @sleekstack/db exec vitest run src/__tests__/sqlite.test.ts &&
sqlite_run pnpm --filter realworld exec vitest run test/postgres.test.ts --reporter=verbose
```

```sh
pg_run pnpm --filter @sleekstack/db exec vitest run src/__tests__/postgres.test.ts --reporter=verbose &&
pg_run pnpm --filter realworld exec vitest run test/postgres.test.ts --reporter=verbose
```

## T007: Compatibility before either story

The following tests are planned, not present today. Use the candidate version in [research](research.md). In the package trial file label T005 probes `Drizzle probe`. In both trial files start each story test's full name with `SQLite Drizzle trial` or `Postgres Drizzle trial`. Keep Conduit cases in the existing destructive test file. Use fresh fixtures and a single runner invocation per fixture, transaction and outside read.

Reset both gates for each run. Run the Postgres probe only if the service is available.

```sh
sqlite_gate=blocked
postgres_gate=blocked
sqlite_run pnpm turbo run typecheck --filter=@sleekstack/db... --filter=realworld --force
sqlite_run pnpm --filter @sleekstack/db exec vitest run src/__tests__/drizzle-trial.test.ts -t 'SQLite Drizzle probe' --reporter=verbose
pg_run pnpm --filter @sleekstack/db exec vitest run src/__tests__/drizzle-trial.test.ts -t 'Postgres Drizzle probe' --reporter=verbose
```

Record the type checks and verbose probe evidence in `decision.md`. Set `sqlite_gate=passed` or `postgres_gate=passed` separately only after type checks pass and that dialect proves execution, in-transaction visibility and typed rollback. Exit status alone is insufficient. A missing, skipped or failed probe leaves that dialect blocked. Mark its six cases untested with the reason. In both test files skip blocked story suites before fixture setup, even for unfiltered runs. Do not count probes as story evidence.

## T013, T018 and T020: Focused cases

Use the applicable story suffix (`read` or `write`) after the dialect label. Run only implemented stories. Repeat both at T020 for eligible dialects only. If neither qualifies, skip the matrix and continue to reporting and cleanup.

```sh
focused() (
  case "$1" in read|write) ;; *) return 1 ;; esac
  case "$2" in
    SQLite) [ "${sqlite_gate:-blocked}" = passed ] || return 1; run=sqlite_run ;;
    Postgres) [ "${postgres_gate:-blocked}" = passed ] || return 1; run=pg_run ;;
    *) return 1 ;;
  esac
  pattern="^$2 Drizzle trial $1"
  "$run" pnpm --filter @sleekstack/db exec vitest run src/__tests__/drizzle-trial.test.ts -t "$pattern" --reporter=verbose &&
  "$run" pnpm --filter realworld exec vitest run test/postgres.test.ts -t "$pattern" --reporter=verbose
)

if [ "${sqlite_gate:-blocked}" = passed ]; then
  focused read SQLite
  focused write SQLite
fi
if [ "${postgres_gate:-blocked}" = passed ]; then
  focused read Postgres
  focused write Postgres
fi
```

## T020: Full verification

Do not run unfiltered tests if either gate is blocked. Record skipped checks and preflight failures in `decision.md`. Never retry a blocked command without its guard.

```sh
if [ "${sqlite_gate:-blocked}" = passed ] && [ "${postgres_gate:-blocked}" = passed ]; then
  if ! pg_run pnpm turbo run test typecheck --filter=@sleekstack/db... --force ||
     ! pg_run pnpm turbo run test typecheck --filter=realworld --force; then
    printf '%s\n' 'Full verification failed or blocked. Record the failure.' >&2
    sqlite_run pnpm turbo run typecheck --filter=@sleekstack/db... --filter=realworld --force
  fi
else
  printf '%s\n' 'Full verification skipped: T007 incomplete.'
  sqlite_run pnpm turbo run typecheck --filter=@sleekstack/db... --filter=realworld --force
fi
sqlite_run pnpm --filter realworld check
```

Record actual read differences, before/inside/after snapshots and failure tags per [contract](contracts/interface.md). Require 4 exact reads, 4 commits and 4 typed rollbacks. Missing, cached-only, skipped or unavailable evidence is untested. Record any mismatch and keep SQL. Remove trial wiring, clear both gates and repeat the guarded baselines before closing the evaluation.
