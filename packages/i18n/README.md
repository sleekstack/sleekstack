# @sleekstack/i18n

An app's words in one catalog per locale, each translation checked against the source catalog's Schema. A guide is at [`/docs/i18n`](../../apps/docs/content/docs/i18n.mdx); `apps/realworld/app/_messages.ts` is the example.

| Export                                         | What it does                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `messages(locale, source, translations)`       | The source catalog and its translations, decoded when it runs; `use` selects the `Translator` by the router's `Locale` for a Locale domain, otherwise by `Base`. An unknown language uses the source Catalog. |
| `translator(locale, catalog)`, `Translator`    | `t(key, vars)` with plurals by `vars.count`, `date` (UTC by default) and `number`, over `Intl` |
| `catalog(entries)` | Builds a Catalog from key and message pairs. A duplicate key throws instead of replacing a message. |
| `catalogSchema(source)`                        | The Schema a translation decodes with: the same keys, plurals and `{name}` variables          |
| `supportedChoice(locales)` | A Schema for an exact Language choice. For `['en', 'de']`, `de` is valid but `de-DE` is not. |
| `negotiate(acceptLanguage, locales, fallback)` | Ranks browser preferences by quality and tries a regional tag's language if no exact match exists. Conduit uses this on direct Home entry without a valid saved choice in Locale segment mode. A configured Locale domain always wins.                                        |
| `languages({ locales, bases, cookie, table })` (`/server`) | The Language choice in Locale segment mode: `preference(headers)`, the root Middleware step `middleware(request, base)` (negotiates direct Home entry, labels each Page's language) and the `switchLanguage` Controller that saves the choice and returns to the Page. |
| `Catalog`, `Message`, `Plural`, `Vars`, `Messages` | The types                                                                                 |
