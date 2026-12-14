# Verify 022 after implementation

Use Node 24, pnpm 11.1.3 and Python 3 from the repository root. Implement 019 first. The proposed export suite must create isolated SQLite data with River tagged travel, Ada and Ben, and use temporary release directories. The existing demo Seeder does not create travel. See [command](contracts/interface.md) and [release model](data-model.md).

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/cache... --filter=@sleekstack/router... --filter=@sleekstack/start... --filter=sleekstack
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/export.test.ts test/page-cache.test.ts test/architecture.test.ts
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

## File-host smoke test

For this manual run use a disposable Conduit database with a published travel article, segment mode, the origin below and unused output directories. Set `CONDUIT_DB` to that database in your shell before building. Stop the live app before serving files.

```sh
export PUBLIC_CONDUIT_URL=http://127.0.0.1:8080
pnpm --filter realworld build
pnpm --filter realworld exec sleekstack export --origin http://127.0.0.1:8080 --out dist/snapshot-a / /de /tag/travel /de/tag/travel
python3 -m http.server 8080 --bind 127.0.0.1 --directory apps/realworld/dist/snapshot-a
```

From another terminal, with no Node server, run:

```sh
curl -fsSL http://127.0.0.1:8080/ http://127.0.0.1:8080/de http://127.0.0.1:8080/tag/travel http://127.0.0.1:8080/de/tag/travel
pnpm --filter realworld exec sleekstack export --origin http://127.0.0.1:8080 --out dist/snapshot-mixed / /settings /article/river
```

Use the same database and public environment in the second terminal. Expect four complete direct reads, then exit 1 for the mixed selection with only Home complete and reasons for both omissions. Stop Python with Ctrl+C. Check included links, language, final Metadata, images, fonts, styles and all local asset requests in a browser. External styles require network access. No RPC or live script should run. Unselected articles, account access, favorites and publishing require live Conduit.

## Required automated assertions

- Only Ada favorites River. Compare Home and travel as Ada, Ben and signed out before and after anonymous revalidation, in both orders, per language (12 live visits per order). Inspect header, viewer and favorite in markup and decoded transfer. Sessions get `private, no-store` with zero Shared page operations. Public copies offer sign-in with no viewer and false favorite.
- Export twice around revalidation. Request four files with all three cookie contexts each time (24 reads). All are anonymous. Scan every file for known private markers and Session values. No missing local dependency or mismatched Metadata is permitted.
- Always test private Storage and nested asset denial. When 011 is available, give the author a private replacement cover. Check the draft URL, Storage key and distinct draft bytes are absent from staging, released files and reports. Test direct and resized draft references as rejected required dependencies. Without 011, mark only this integration case not applicable.
- Remove a required asset and separately publish Lake during staging from a second database connection. Require omission and explicit incomplete reasons for affected documents or fresh Lake content in the race. Check previous files remain unchanged and a new export includes Lake.
