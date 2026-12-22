# Implementation Plan: CLI tools

`packages/cli/src/commands.ts`: the five commands, loading the app as `db:*` does. `packages/start/src/command.ts`: `AppCommand`. Conduit: `modules/identity/services/commands.ts`, exported from `server.ts`. Constitution: I. Conduit's moderator command and shell; II. one app loader for every app command; III. commands are Effects; IV. SQLite by default, Postgres identity handled.
