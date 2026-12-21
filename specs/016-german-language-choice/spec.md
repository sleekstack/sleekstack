# Feature Specification: German pages and language choice

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 7.4. Extend German to Conduit's article, editor and settings pages. Remember a visitor's language without personalizing Shared pages.
**Dependencies**: None. Conduit already has English and German Catalogs, the `/de` Locale segment and a language switcher (2.12).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Read and edit in German (Priority: P1)

As a German-speaking Conduit author, I want to read comments, publish an article and update my profile without switching to English.

**Why this priority**: The existing German feed leads readers to tasks that still need translation.

**Independent Test**: Sign in as an author. Open `/de/article/test`, `/de/editor` and `/de/settings` directly and through navigation. Use an English article and comment to distinguish authored text from site labels.

**Acceptance Scenarios**:

1. **Given** the German article, **when** the reader views author actions and comments, **then** labels, counts, dates and empty messages use German. The title, body, names and comments remain as written.
2. **Given** the German editor, **when** the author submits a missing title and then corrects it, **then** instructions, error messages and publish controls are German and publication opens the German article.
3. **Given** German Settings, **when** the author corrects a rejected profile update and saves, **then** field labels, feedback and actions use German and only that author's profile changes.

### User Story 2 - Return in the chosen language (Priority: P1)

As a visitor, I want Conduit to remember my choice but still open a link in its stated language.

**Why this priority**: Automatic selection must not override a deliberate choice or change a shared link's meaning.

**Independent Test**: In a browser that prefers German, choose English in the footer, close and reopen the browser, then enter at `/`. Open `/de/article/test` and return to `/`. Repeat with the languages reversed.

**Acceptance Scenarios**:

1. **Given** saved English and a German browser, **when** the visitor returns at `/`, **then** Home opens in English. Opening `/de/article/test` shows German without replacing the saved English choice.
2. **Given** saved German and an English browser, **when** the visitor enters at `/`, **then** Home opens at `/de`. An explicit `/article/test` still opens in English.
3. **Given** no valid choice, **when** the visitor enters at `/`, **then** the highest-ranked supported browser language wins. With no supported language, Home opens in English.
4. **Given** a German article, **when** the visitor selects English, **then** the same article opens in English and the new choice applies on the next visit.

### User Story 3 - Share a feed without sharing preferences (Priority: P1)

As a reader, I want a public feed link to show the same language to everyone without revealing another reader's account.

**Why this priority**: One visitor's page can be reused for another visitor.

**Independent Test**: Visit the same German tag page with opposing language choices while signed out. Repeat with two distinct signed-in accounts and a signed-out visitor before and after revalidation.

**Acceptance Scenarios**:

1. **Given** opposite preference cookies, **when** signed-out readers open the same German tag address, **then** both receive identical public HTML and Loader data for the same content, with no saved choice or preference cookie set by the Shared page.
2. **Given** two accounts with different reader actions, **when** each opens the feed before and after revalidation, **then** each sees only its own state and the signed-out visitor sees neither account's private state.

### Edge Cases

- Ignore invalid or expired choices. If storage is blocked, the switch still opens the selected language. Do not send the visitor back to the previous language in a loop.
- A German regional preference such as `de-AT` matches German. A language with zero preference weight is not a browser choice.
- A signed-out request for German Settings still goes to German login. A language change cannot grant access or translate user content.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Conduit MUST translate all site-provided article, editor and settings text, including validation, empty states and actions, and use German dates, numbers and plurals on German pages. It MUST preserve authored text and existing English pages.
- **FR-002**: Direct visits, navigation and task redirects MUST agree on the selected language, including the document language and `Content-Language`. Access checks MUST remain in force.
- **FR-003**: An explicit switch MUST open the equivalent page and replace the saved choice for future visits in that browser, including signed-out visits. Opening a link alone MUST NOT change that choice.
- **FR-004**: An explicit language address MUST win. On neutral entry, Conduit MUST use a valid saved choice, then `Accept-Language` (browser preferences), then English. Selection MUST terminate without a redirect loop.
- **FR-005**: Shared page HTML and encoded Loader data MUST depend on the resolved public page, never preference cookies or private state. A Shared page MUST NOT set a preference cookie or share a visitor-specific redirect.
- **FR-006**: Requests with a Session MUST bypass Shared page reads and writes and receive `Cache-Control: private, no-store` for that page. Revalidation MUST run without a Session.

### Key Entities

- **Language choice**: English or German explicitly selected by a visitor in one browser.
- **Locale segment**: `/de` identifies German pages. English pages have no segment.
- **Shared page**: A public page reusable across signed-out visits to the same language address.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All three tasks in Story 1 work by both entry methods with zero untranslated site messages and zero changes to authored text caused by translation.
- **SC-002**: Both language choices survive a browser restart. In both directions an explicit article link wins, and the next neutral visit still honors the saved choice. All three fallback cases (German, English, unsupported) end on one Home page without a loop.
- **SC-003**: Opposing preferences yield identical public content at the same German tag address. Across three visitors and two rounds, zero visits expose another account's private state or saved choice.

## Assumptions

- Direct entry at `/` without an explicit switch is neutral. `/de`, links to a specific language and unprefixed English deep links are explicit. A saved choice belongs to the browser, not the account.
- Translation of articles, automatic transfer of unsaved edits, locale domains (7.5) and localized prerendering (8.2) are outside this item.
