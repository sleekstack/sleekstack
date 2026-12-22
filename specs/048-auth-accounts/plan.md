# Implementation Plan: Auth accounts

`packages/auth/src/password.ts` (cost in the hash, `needsRehash`, `passwordRule`) and `grants.ts`. Conduit: `UserModel.roles` with generated Migration `0011_account_roles`, `SignedIn.roles`, `access` in the identity module, the comment Policy, and the rehash at login with a compare-and-set update. Constitution: I. Conduit's moderator and login; II. Policies stay the place that decides; III. Forbidden stays typed; V. roles are never in a public answer.
