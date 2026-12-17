# @sleekstack/record

Define Record Types: Effect Schemas, Drafts, reactive Records and optional adapter operations for one kind of value the browser reads and writes. Guides: [Records](../../apps/docs/content/docs/records.mdx) and [Forms](../../apps/docs/content/docs/forms.mdx).

| Export                                                     | What it does                                                                                                                                                                                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineRecord(type, definition)`, `RecordDefinition`       | Derive read, query and list Schemas and Records keyed by `id`. `writable` adds create, update and Draft (`RecordWrites`).                                                                                                                               |
| `defineSerializer(model, { fields, extra })`, `Serializer` | A Model's listed fields and computed fields plus `extra`, for `defineRecord`; `serialize(row, extra)` turns a row into the value; `validate(body)` and `validatePartial(body)` decode a create and an update body, without the key or `readOnly` fields |
| `RecordOperations`, `RecordAdapter`                        | Reactive Record access and the contract for optional operations supplied to `.withAdapter`                                                                                                                                                              |
| `fieldErrors(error)`                                       | Group an Effect Schema failure by field path, including nested fields and array indexes                                                                                                                                                                 |
| `stampLoad(effect)`                                        | Stamp a Loader's result with the tick its load started, so a later write wins over it                                                                                                                                                                   |
| `useForm(schema, initial, send)`, `Form`                   | A form whose Draft is sent as it is: the Draft, its `submit` action, `outcome`, `result` and `pending`                                                                                                                                                  |
| `useDraft(spec, source)`, `DraftSpec`, `Draft`             | A form's values: `field(name)` atoms, `toDto()` to validate and convert, `reset()`                                                                                                                                                                      |

A Record Type never reaches `Db`. The server's persistence is a Model, in `@sleekstack/model`.

## Validation

Set `id` to a required field that decodes to a string or number, and declare `fields`. List the fields a caller may write in `writable`: only these keys enter `createSchema`, `updateSchema` and `draftSchema`. Override individual fields with `create`, `update` or `draft`. Updates inherit create rules but each field is optional by default. Without `writable` the Record Type is read-only and has none of these. `schema` includes read-only `relations`; `listSchema` describes an array of those values. `querySchema` includes optional `limit`, `offset` and `filterable` fields, with `query` for custom fields.

Use `useDraft(record.draft, seed)` for a create form. Supply the encoded field values, not the decoded values of a transforming Schema. `toDto()` decodes them with `createSchema`. Use a custom `DraftSpec` for other conversions or local inputs. Validate again in the Server Service and use the decoded result, not the original object. See [Conduit's article Record Type](../../apps/realworld/modules/articles/domain/record.ts).

## Records and adapter operations

`atom(id)` returns an `Option` atom. `push(wire)` decodes the read Schema's encoded value and stores the result under its decoded id. `evict(id)` clears the Record. Both return Effects for the current Store, with no SQL access.

Use `.withAdapter({ ... })`, or `.withAdapter(Tag)` to forward to a service, to get a Record Type with the supplied operations and the same Identity Map. Each operation returns an Effect and preserves the adapter's typed errors and services.

- `find(id)` decodes the adapter's wire result and puts it into the live Store.
- `where(query)` checks decoded query input and returns the adapter's result unchanged. The adapter validates that result and can include totals. `all()` is one `where({})` call, subject to the adapter's default pagination.
- `create(input)` and `update(id, input)` check decoded input, such as the result of `draft.toDto()`, then decode the adapter's wire result. A read-only Record Type exposes neither. `delete(id)` delegates to the adapter.

Lists and writes do not change Records. After an acknowledged save, push the accepted value in encoded form. Encode it first if you have a decoded result from a transforming Schema. Evict the old id after a rename and the deleted id after an acknowledged delete. If a Loader or list also pushes Records, guard late results separately. See [Conduit's article Record helpers](../../apps/realworld/modules/articles/application/record.ts).

## When a write overtakes `find(id)`

Concurrent calls share one adapter request for the same live Store, Record Type and id until `push` or `evict` replaces that slot. Even evicting an empty slot counts. The next `find` starts a new request without waiting for the old one.

If an older request succeeds after its slot changed, all its waiters receive an Effect interruption. They do not receive the old record, and the Store never publishes it. The same rule applies if the **decoded** id differs from the requested id: neither slot is written. Adapter and Schema failures keep their typed errors. Disposing the Store interrupts pending requests.
