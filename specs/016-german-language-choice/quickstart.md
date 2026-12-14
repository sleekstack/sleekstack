# Quickstart: german language choice

Run from the repository root after implementation. Use Node 24, pnpm 11.1.3 and a clean local test environment. No external service is required. The focused run uses the test cases specified in [the plan](plan.md), including new cases that do not exist on the baseline.

```sh
pnpm install --frozen-lockfile
pnpm turbo run build --filter=realworld^...
pnpm --filter realworld exec vitest run test/i18n.test.ts test/article.test.ts test/auth.test.ts test/no-script.test.ts test/page-cache.test.ts
```

## Verify [the contract](contracts/interface.md)

1. In the i18n and article tests, sign in, create Test with an English body and comment, then load /de/article/test, /de/editor and /de/settings directly and through navigation. Check every state in the T001 inventory against the German Catalog, including accessible labels, dates, plural counts and failures. Require no missing, unexpected or untranslated site text. Compare names, titles, bodies, tags, comments and editable values exactly against fixtures, including values that match site labels. Allow only deliberate edits. Reject a blank title and duplicate email, correct both and save. Check the German article destination, unchanged authored text and unchanged second account. Repeat in English. Signed-out /de/settings must go to /de/login.
2. In a separate terminal run `CONDUIT_DB=:memory: pnpm --filter realworld dev`. Use the printed local URL. With German preferred, choose English in the footer. Restart the browser with the same profile. Direct / must be English, /de must remain German, then / must still be English. Reverse the languages. Block cookies and switch from /de to English Home. Expect one final Home, not repeated redirects. Stop the server after the check.
3. In the entry tests send de-AT, de;q=0,en;q=1 and an unsupported language with no valid cookie. Expect German, English and English respectively. Check expiry, a malformed choice, repeated query values on article switches and refusal of a foreign return address. Verify the preference cookie appears only on the explicit switch response. Compare the same German tag with opposing choices byte for byte.

For shared content, run Ada, Ben and a signed-out visitor in both orders before and after anonymous revalidation. Only Ada favorites River. Compare header, viewer and favorite state in HTML and decoded Loader data. Expect no account or Session values in public responses. Assert zero Shared page reads and writes for both Sessions and `Cache-Control: private, no-store`. Inspect the revalidation request for absence of credentials.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/i18n...
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

Require exit status zero for every check. The tests themselves assert the expected negative cases. Do not mark the roadmap item complete on a skipped check.
