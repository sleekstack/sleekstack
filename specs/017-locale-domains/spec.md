# Feature Specification: Locale domains

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 7.5. Let Conduit serve English and German on separate configured domains without mixing links, redirects or Shared pages.
**Dependencies**: Roadmap 5.5, Host and header conditions (spec 005); 7.4, German pages and language choice (spec 016); 8.1, Runtime Public variables (spec 018) for the public origins.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Follow a link in the intended language (Priority: P1)

As a Conduit reader, I want an article link to keep its language when I send it to someone with different preferences.

**Why this priority**: A domain that changes language by visitor cannot reliably identify a translated page.

**Independent Test**: Configure `en.conduit.test` for English and `de.conduit.test` for German. Open `/article/test` on each host with the opposite saved choice and browser preference. Compare direct visits with visits from Home.

**Acceptance Scenarios**:

1. **Given** the German host, **when** a reader opens Home and selects the article, **then** the article stays on that host at `/article/test`, shows German controls and names `https://de.conduit.test/article/test` as its canonical address.
2. **Given** the English host, **when** a reader opens the same path directly, **then** the controls and document language are English and the canonical address uses the English host.
3. **Given** either article address with `?ref=feed`, **when** the reader switches language, **then** the other configured host opens the same article with the query intact. Switching back restores the original address.

### User Story 2 - Reach the right destination after a redirect (Priority: P1)

As a visitor, I want an old article link or a sign-in prompt to keep me on the intended site.

**Why this priority**: A wrong redirect can send readers away from the trusted site or apply a rule meant for a different host.

**Independent Test**: Enable the legacy article redirect only on the German host. Request `/articles/test?ref=mail` and signed-out `/settings` on both hosts.

**Acceptance Scenarios**:

1. **Given** the German-only rule, **when** the old link opens on the German host, **then** it redirects to `/article/test?ref=mail` there. The same request on the English host does not trigger that rule.
2. **Given** a signed-out reader, **when** Settings opens on either host, **then** the reader reaches `/login` on that host without seeing private settings.
3. **Given** no domain mapping, **when** a reader follows an article from `/de` or opens `/de/settings` signed out, **then** the article and login addresses keep `/de` on the original site.

### User Story 3 - Keep public feeds separate (Priority: P1)

As a Conduit reader, I want the feed in my site's language even when the other site served the same path first.

**Why this priority**: The same path on two hosts can represent different public pages and different reader actions.

**Independent Test**: Open Home on both hosts in alternating order. Repeat as two accounts with different favorites and a signed-out visitor before and after publishing an article that revalidates Home.

**Acceptance Scenarios**:

1. **Given** a signed-out German Home already served, **when** English Home opens and German Home opens again, **then** each shows its own language, links and public data. Reversing the order gives the same result.
2. **Given** different favorites, **when** both accounts and the signed-out visitor open both sites after publication, **then** each sees the new article in the correct feed and only the account that marked a favorite sees its personal selection.

### Edge Cases

- An unknown host cannot supply a public origin for links, redirects or canonical addresses, or receive a configured host's cached page. Reject it when mappings are active.
- Reject conflicting assignments for the same host rather than selecting a language by configuration order.
- In domain mode, a German `/de/article/test` link on either configured host resolves to the German host's `/article/test` without repeating the segment or losing the query. A redirect must not loop.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Operators MUST be able to associate each configured public host with one supported language. Conduit MUST reject ambiguous mappings and unknown hosts in domain mode.
- **FR-002**: The mapped host MUST select the language ahead of saved or browser preferences for unprefixed paths. Local links, direct visits, document language and canonical URLs MUST agree with the selected public origin and language.
- **FR-003**: Language switches MUST target the equivalent path on the other configured origin. Existing German segment links MUST resolve to the German origin in domain mode. Both MUST preserve the query without duplicate segments or loops.
- **FR-004**: Redirects MUST honor host conditions and access checks. Local redirects MUST retain the selected host and applicable query. Without mappings, Conduit MUST retain English paths, the `/de` Locale segment and the entry rules from 7.4.
- **FR-005**: Shared page HTML and encoded Loader data MUST stay separate by host and language. Revalidation of the same public path MUST cover both hosts without a Session. Neither public result may contain private state.
- **FR-006**: On both hosts, requests with a Session MUST bypass Shared page reads and writes and receive `Cache-Control: private, no-store` for that page.

### Key Entities

- **Locale domain**: A configured public host that identifies one language for Conduit pages.
- **Canonical URL**: The preferred public address for a page in the selected language, independent of referral parameters.
- **Shared page**: The signed-out view of a public path for one host and language.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All four article visits (two hosts, two entry methods) show the expected language and canonical address. A round trip between languages preserves the article and query both ways.
- **SC-002**: Exactly one of the two legacy requests triggers the German-only rule. Both guarded visits stay on their original host. With mappings off, both German destinations retain `/de`.
- **SC-003**: Across 12 Home visits (two hosts, three visitors, before and after publication), zero visits show the wrong language or another reader's private state. All six later visits show the new article.
- **SC-004**: One conflicting mapping and one unknown host are both rejected. Neither produces a public page or a redirect to an unapproved host.

## Assumptions

- The example hosts represent two configured secure public origins serving the same Conduit articles. Both use the same article slugs. A German segment is an explicit German link, not a second language choice on the English host.
- Tests sign in separately on each host. Sharing credentials across domains, registering domains and generating localized snapshots are outside 7.5. Implementation depends on all three roadmap prerequisites, including 8.1.
