# @sleekstack/model

Records in an Identity Map, and Drafts for forms. Guides: [Models](../../apps/docs/content/docs/models.mdx) and [Forms](../../apps/docs/content/docs/forms.mdx).

| Export                                         | What it does                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `defineRecord(type, { fields, adapter })`      | A Record Type: one record per id in the Store. `atom(id)`, `push(wire)`, `evict(id)`, `find(id)` |
| `RecordAdapter`, `AdapterTag`, `FindError`     | The adapter service a Record Type reads through                                                  |
| `useDraft(spec, source)`, `DraftSpec`, `Draft` | A form's values: `field(name)` atoms, `toDto()` to validate and convert, `reset()`               |
