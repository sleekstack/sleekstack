# Offline authoring contract

From the workspace root, `pnpm --filter realworld db:generate` reads the two article schemas, `apps/realworld/drizzle/baseline.json` and existing Migration filenames. No URL, connection or DDL execution. No new framework command.

- Equal: exit 0, report no change, write nothing.
- Additive: exit 0, print the path to `apps/realworld/drizzle/pending/<key>.ts`. Inspect both dialects there. The sibling `baseline.json` describes the proposed state. No existing file is replaced.
- Missing or incompatible metadata, unsafe or mismatched change, or occupied pending directory: fail without promotion. Review manually; never guess a rename or run a rebuild.

After review, move the numbered file into `modules/shared/services/migrations/` and replace the reviewed baseline with the pending one. Remove the empty pending directory. Recheck numbering before promotion. The default export is a Migration requiring Db. Existing startup or `sleekstack db:migrate` runs it by id. Kit has no execution or journal role.
