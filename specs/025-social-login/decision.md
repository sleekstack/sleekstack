# 025: Who can sign in with an external identity?

**Open.** [Roadmap 9.1](../../ROADMAP.md#phase-9-conditional-work) blocks planning and implementation until both choices are recorded.

- **Provider:** Name one provider and its stable account identifier. Options include GitHub OAuth with the provider account ID, or a named OpenID Connect issuer with its subject. GitHub is only a roadmap example. Confirm the provider supports the required callback origins and a test account.
- **Linking:** Require an existing member to sign in again with a password and explicitly link the external identity, or also allow a new member to register and then link. The first option excludes new readers until they register. The second needs rules for username, password, recovery and conflicts. Neither may link by email alone.

**Evidence.** In `apps/realworld/modules/identity/services/`, `identity.ts` requires a password at registration and checks unique email and username. `session.ts` defines the existing Session. A linked test identity does not explain how a reader obtains a link.

**Next:** Record the provider and expected outcome for linked, unknown, email-matched and already-owned identities in the [spec](spec.md). Then validate two separate inboxes, cancellation, expiry, wrong browser, concurrent returns, replay after logout and password fallback (SC-001 to SC-003).
