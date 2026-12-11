# @sleekstack/i18n

An app's words in one catalog per locale, each translation checked against the source catalog's Schema. A guide is at [`/docs/i18n`](../../apps/docs/content/docs/i18n.mdx); `apps/realworld/app/_messages.ts` is the example.

| Export                                         | What it does                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `messages(locale, source, translations)`       | The source catalog and its translations, decoded when it runs; `use` is the render's `Translator`, by the router's `Base` |
| `translator(locale, catalog)`, `Translator`    | `t(key, vars)` with plurals by `vars.count`, `date` (UTC by default) and `number`, over `Intl` |
| `catalogSchema(source)`                        | The Schema a translation decodes with: the same keys, plurals and `{name}` variables          |
| `negotiate(acceptLanguage, locales, fallback)` | The offered locale an `Accept-Language` header prefers                                        |
| `Catalog`, `Message`, `Plural`, `Vars`, `Messages` | The types                                                                                 |
