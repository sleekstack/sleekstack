# Preview request contract

`GET /preview` and `GET /preview/:slug` (also under `/de`) use the signed-in layout and `savedDraft`. A new target always refers to the current viewer, never the sender of a link. A visitor goes to login. A missing save shows an empty state. A denied, stale or unknown revision target returns 404. The preview Loader projects only the text draft, not the editor revision or cover state. No private Metadata. Session pages are private, no-store.

`POST /_sleek/fn/DraftsApi.get` takes `{ target }`. The service requires a viewer and ownership for edits. No preview write endpoint. Home, tag and article responses do not read drafts. The exporter must reject both guarded routes and emit anonymous Home and tag copies without private text or links.
