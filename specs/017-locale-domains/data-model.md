# Data model: Locale domains

- **Locale domain:** supported language, normalized hostname, effective port and trusted public origin. Conduit takes one English and one German HTTPS origin. No credentials, path except root, search or fragment. Normalize case, IDNA and default ports before checking uniqueness. Reject repeated language or hostname, even under a different port. No mapping selects segment mode; a partial mapping is invalid.
- **Resolved address:** configured origin, locale, Base, neutral pathname, ordered search and original request address. In domain mode Base is empty in both languages. Original address drives 005 conditions. A rewrite changes only the routed path. An explicit German segment selects the German canonical host only after the incoming authority passes validation.
- **Canonical URL:** configured origin plus localized public pathname without referral search. Article slug is encoded once. The switch destination keeps search, unlike the canonical URL.
- **Session:** scoped to the current host. A domain change starts a document request using only destination cookies. No Session data travels in the URL or public configuration.

Startup validates the map once. Request states are rejected, canonical redirect, or resolved. Only resolved Pages can reach shared lookup. No persistent mapping table.
