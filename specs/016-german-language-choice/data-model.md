# Data model: language choice

- **Catalog:** English source and German translation keyed by task and message. Each task and message pair must be unique and present in both languages. Same variables and plural shapes in both. Reject missing or extra keys on load. The Translator formats counts and UTC dates. Names, titles, article bodies, tags, comments and editable values are opaque text.
- **Language choice:** one host-only conduit_lang cookie per browser, value en or de. No account identifier. Absent, expired, malformed, duplicate or unsupported values mean no choice. A successful explicit switch replaces the value and sets Max-Age to 31536000 seconds (365 days). Ordinary links and account changes never write it.
- **Resolved Page:** locale, Base, route pathname without Base, original search. In segment mode en maps to the empty Base and de to /de. Only direct GET / is neutral. Select valid choice, then highest positive supported browser preference, then en. Explicit addresses skip those reads.
- **Display failure:** typed failure tag plus known field and, where available, a validation code. Select the corresponding message. Fall back to a localized field or task error for unknown details. Do not parse translated strings or echo an error query.

A switch changes only browser preference and location. A denied guarded request goes to login under the resolved Base. A language change neither copies a Session nor transfers unsaved edits. No database change.
