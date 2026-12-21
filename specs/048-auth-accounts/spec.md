# Feature Specification: Auth accounts

**Feature Branch**: `develop` (existing branch, feature 048)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `auth-accounts` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: Where are grants stored? → A: An account stores its role names (Conduit: a JSON `roles` field); what each role may do is declared in code with `grants`, beside the Policies that ask. A grants table would let a running app change what a role means without a deploy, which no Conduit feature needs.
- Q: Reusable account fields? → A: Deferred. Sharing field declarations already works by spreading an object, and Conduit has one account Model, so a shared set would have no use here. It joins the conditional `model-inheritance` start condition.
- Q: How does a hash say it is old? → A: It stores its cost: `scrypt$<cost>$<salt>$<key>`. A hash in the older three-part format, or at another cost, needs a rehash. The default cost stays Node's 16 384, so Conduit's next logins only rewrite the format.
- Q: Password rules? → A: Opt-in length rules (`passwordRule({ min, max })`), as capability-map decision 4 says; Conduit keeps none.

## Requirements

- **FR-001**: `hashPassword` MUST store its cost; `verifyPassword` MUST check both formats; `needsRehash` MUST say when a hash was made otherwise.
- **FR-002**: `passwordRule` MUST check `min` and `max` with their own messages.
- **FR-003**: `grants` MUST answer whether any of an account's roles has a grant.
- **FR-004**: Conduit MUST store roles on `UserModel`, carry them on the viewer, let a moderator delete any comment, and replace an old hash at login without ending a session.

## Success Criteria

- **SC-001**: Package tests cover both hash formats, costs, malformed hashes, rules and grants.
- **SC-002**: A Conduit test lets a moderator delete another reader's comment and refuses another reader; another replaces a three-part hash at login, and the earlier token still works.
