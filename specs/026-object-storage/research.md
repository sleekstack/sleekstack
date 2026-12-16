# 026 research: Storage without a persistent upload directory

Roadmap 9.2 requires an actual deployment need. Spec 011 and roadmap 6.3 are complete. No provider, rollout or migration is implied. These are design decisions, not results from a running S3 service.

## Driver boundary

**Decision:** Add `@sleekstack/storage/s3` over the existing private `Driver` and `makeStorage` in `packages/storage/src/storage.ts`. Export those internals to the sibling module only. Use `@aws-sdk/client-s3` v3 as an optional peer of Storage, a dev dependency there and an explicit server dependency of the reference app. Load the subpath only in the S3 branch. Verify the selected release against the repo's supported Node version before locking it.

**Reason:** [S3Client](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/s3/) handles signing, endpoint addressing and response streams. Use GetObject, PutObject and DeleteObject, not public ACLs. Set compatibility checksum modes to WHEN_REQUIRED where supported. The existing service owns key checks, content types, locks, Sharp, widths, formats and response headers. No TanStack library in this stack owns S3 object I/O. A second Storage service, custom SigV4 or an eager SDK import duplicates behavior or adds cost to disk users.

## Failures and retirement

**Decision:** Convert rejected driver promises to a redacted tagged Storage failure. Propagate through put/get/delete, map serve failures to 503 no-store, and handle at app boundaries. This widens the error union for typed callers. Document the upgrade. Do not classify a missing container, 403 or broken stream as a missing key. Require the provider to distinguish missing keys (including appropriate list permission on AWS; see [GetObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html)).

**Reason:** `Effect.promise` currently treats rejection as a defect. `avatar.ts` retries deletion then logs; `drafts.ts` already retains failed deletes in `retired_covers`. Use a durable retry record for avatar cleanup too. Preserve standalone POST `/uploads` and its immediate read by tracking staged/retired keys rather than requiring every URL to match `users.image`. Never delete by broad prefix. Existing `dropSizes` addresses 16 widths × 2 formats even on fresh put. Start with bounded exact deletes, measure request cost before release; batch only if provider support and per-key errors are tested. Wait for all in-flight mutations before releasing locks. A process-local lock cannot fence another server: test late variant writes and recheck retirement after encoding. No claim of atomic SQL plus object writes during a service outage.

## Private previews

**Decision:** Retain author Session checks and require an additional app signature for exactly one preview representation on both backends. Use an additive Storage signing/verification helper with a separate purpose and Effect Clock. Derive its signing key from the existing redacted auth secret. Return a signed original in the existing `previewUrl`; issue sizes only through the same authorized draft read. Keep the private container inaccessible from browsers.

**Reason:** The live draft Controller currently calls public `serve` after a database lookup. Global `private: true` would break avatars and published covers. The generic `signedUrl` signs key and expiry only; `packages/storage/src/__tests__/storage.test.ts` deliberately appends widths. A direct provider URL bypasses Session checks and revocation on publication. A stricter opt-in helper avoids changing existing generic links.

## Isolated local service

**Decision:** Use `s3rver` 3.x and `@types/s3rver` as test-only root dev dependencies for a shared Node fixture. Use its programmatic server with `configureBuckets`, loopback, port 0, temporary directory, path-style requests and dummy credentials. Verify the actual bound port, SDK interoperation and teardown before adopting the pin. Never use ambient AWS configuration. No installation in this planning step.

**Reason:** A real HTTP exchange exercises serialization, body consumption and object persistence; a mocked client cannot. An external account or shared Docker service risks collisions. The emulator is not proof of provider IAM, signature enforcement or durability. Before rollout verify the chosen private endpoint and permissions separately. If the emulator fails the compatibility or dependency review, stop and reconsider a pinned disposable container instead of skipping tests.
