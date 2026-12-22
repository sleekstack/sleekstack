# Validate feature 038

Run this guide after implementation. Use Node 22.20 or newer in the Node 22 line, pnpm 11.1.3, and a disposable Postgres service if you are validating both Dialects. From the repository root, install and build the workspace dependencies:

```sh
pnpm install --frozen-lockfile
pnpm turbo run build --filter=realworld^...
```

## 1. Check field values and rules

```sh
pnpm --filter @sleekstack/model exec vitest run
pnpm --filter @sleekstack/record exec vitest run
pnpm --filter @sleekstack/start exec vitest run
```

- Create and update values through the Serializer. Verify inclusive bounds, nonblank checks, patterns, custom checks, and aggregated field errors. Confirm that read, filter, and Draft paths still accept a legacy value; an unrelated partial update must not revalidate it.
- Test an explicit Record Type override that accepts a title over the Model limit. Confirm that the Record Type can accept it, the persisting Service returns a title error, and a direct default Repository write dies before SQL. An own Kysely write must not run the rule. Add a mixed case where the override rejects one field and the Model rejects another; expect both fields in the typed Service failure.
- Round-trip dates, booleans, and JSON through default operations and typed own queries. Include joined aliases, `returning`, the conflict-update path, `null`, `false`, `[]`, opted-in defaults, and a whole-value JSON equality filter. Verify that a typed join requiring another Model needs the runtime Models map, and that codec-aware queries fail before SQL when required metadata is missing. Verify two milliseconds in one second sort correctly and an impossible calendar date fails. A corrupt stored JSON value must identify its table and field.
- Run the Migration generator on disposable Model fixtures. Compare the DDL for both Dialects. A rule-only change must leave the snapshot unchanged and emit no DDL.

## 2. Test the populated upgrade on both Dialects

Use the Node SQLite path with a temporary file. For Postgres, use the repo's CI Postgres service or start a disposable local instance. Create separate empty databases for package tests, ordinary Conduit tests, article tests, and the 038 upgrade. Export the existing `TEST_POSTGRES_URL`, `CONDUIT_TEST_POSTGRES_URL`, and `CONDUIT_ARTICLE_TEST_POSTGRES_URL` as needed, and set `CONDUIT_FIELD_TEST_POSTGRES_URL` to the dedicated upgrade database. The upgrade fixture must start at `0007`; do not point it at a database already migrated by the app test setup. Do not use any shared or production database.

Run the same upgrade file on SQLite and Postgres. This release check must stop if the dedicated URL is absent. The suite must run both cases with that URL set; a skipped case does not count.

```sh
: "${CONDUIT_FIELD_TEST_POSTGRES_URL:?Set the dedicated disposable Postgres test URL}"
pnpm --filter realworld exec vitest run test/model-fields-migration.test.ts
```

CI must set this URL and pass it through Turbo's `test` environment. Confirm both Dialects ran and neither case was skipped.

1. Apply Migrations through `0007`. Insert legacy comments with two times in the same second, a Saved draft with quoted and emoji tags, an Account, and an article with a 300-character title. Record comment response strings, keys, and tag values before upgrade.
2. Apply the new Migration with the app stopped. Reopen using the new Models. Compare exact REST date strings, millisecond order, draft tag values and order, and all fixture keys. Verify actual Dialect column types and that the existing Account starts with the digest enabled.
3. Run boot again and check that the new Migration is recorded only once. In isolated failure fixtures, use an invalid date, a valid timestamp with a non-UTC offset, and an invalid tag shape. Verify that preflight names the failing field and leaves data and Migration history unchanged.

## 3. Check Conduit behavior

- Submit titles of 0, 1, 200, and 201 code units through the hydrated editor, the editor's native new-article form, and REST. Include an emoji boundary case and a submission with more than one invalid field. Verify the same verdict, field messages, REST 422, and no article change on refusal. Submit the rendered native form, not a hand-built imitation. On `/de/editor`, follow its private feedback redirect and confirm that blank and overlong titles have distinct German field messages. Publish a Saved draft with quoted and emoji tags using that form and confirm its reference and tags survive decoding.
- Open, list, and edit the legacy article. Publish a body-only update without resending the old title. Submit the same title explicitly through REST and check that it is refused. Save and reopen an incomplete Saved draft; its tags and text must survive an unsuccessful publish.
- Use two Accounts following the same author. Clear the first Account's digest checkbox using the hydrated Settings form and the native form in separate runs. Reload and verify it is still off. Confirm the second Account sees its own enabled setting, a signed-out request cannot read or set it, and public REST user responses do not change. Check `Cache-Control: private, no-store` on both the Settings document and the preference RPC response. Run the schedule and a Job queued before the opt-out: only the enabled Account receives mail. Pause another Job before its final recipient lookup, commit the opt-out, and confirm the transport is not called. Re-enable the setting and verify eligibility returns.

## Release gates

```sh
pnpm turbo run test typecheck --filter=@sleekstack/model... --filter=@sleekstack/record... --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

If `packages/cli` needs a change, also run `pnpm turbo run test typecheck --filter=sleekstack`. Verify the generated API reference and the guides' realworld includes. Record the Dialects, test results, and any skips before marking Roadmap 12.1 complete.

## Verification record

- Node 22.20.0, pnpm 11.1.3, SQLite and disposable Postgres 17. The initial combined package baseline stopped at the Record test command; the focused pre-change Record run did not reproduce that failure. No separate pre-change Conduit baseline was captured.
- The final Model, Record, Start, and dependency Turbo gate passed (22 tasks). The final Model run covered 57 tests across both Dialects.
- The focused Conduit run passed 269 tests, including browser hydration, native form submissions, legacy edits, and the digest Jobs. The populated upgrade gate passed all 12 cases with no skips, including data preservation and rollback on invalid legacy values on both Dialects.
- The combined Conduit run had three failures under concurrent load. A full rerun with `--maxWorkers=2` passed all 42 files: 600 tests passed and five optional realtime broker cases were skipped. Conduit type checking and `sleekstack check` passed separately.
- The combined docs gate timed out under concurrent load. Docs test and typecheck, API generation, and the standalone build with its link check passed when run separately. No live browser session was used.
