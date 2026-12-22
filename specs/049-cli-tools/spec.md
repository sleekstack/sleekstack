# Feature Specification: CLI tools

**Feature Branch**: `develop` (existing branch, feature 049)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `cli-tools` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: Where does an app declare its commands? → A: `server.ts` exports `commands`, as it exports `seeders`; `sleekstack run <name> [args...]` runs one in the app's runtime, and `sleekstack commands` lists them.
- Q: What does the shell offer? → A: A Node REPL with `run(effect)` in the app's runtime, `load(id)` for its modules through its Vite, and `Effect`. It reads lines as they come, so a scripted input waits for each answer.
- Q: Export and load which format? → A: A table's rows as a JSON array, as stored, between databases of one Dialect; a load is one transaction, and on Postgres the `id` identity continues after the loaded rows. Moving rows between Dialects is out of scope.

## Requirements

- **FR-001**: `run`, `commands`, `shell`, `db:export` and `db:load` MUST exist in the CLI; `AppCommand` MUST type a command.
- **FR-002**: Conduit MUST export a command that makes an account a moderator, and its shell MUST read an article through its Repository.

## Success Criteria

- **SC-001**: `cli.test.ts` runs the moderator command and a failing one, reads an article in the shell, exports users and articles, starts fresh, loads them back with identical rows, and refuses a second load of the same users without changing the table.
