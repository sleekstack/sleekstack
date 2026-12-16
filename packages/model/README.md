# @sleekstack/model

Define Effect Schemas, Drafts, reactive Records and optional adapter operations on one Model. Guides: [Models](../../apps/docs/content/docs/models.mdx) and [Forms](../../apps/docs/content/docs/forms.mdx).

| Export                                             | What it does                                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `defineModel(name, definition)`, `ModelDefinition` | Derive read, create, update, Draft, query and list Schemas. Set `id` to add Records.                   |
| `ModelRecords`, `ModelAdapter`                     | Reactive Record access and the contract for optional operations supplied to `.withAdapter`             |
| `fieldErrors(error)`                               | Group an Effect Schema failure by field path, including nested fields and array indexes                |
| `defineRecord(type, { fields, adapter? })`         | A standalone Record Type. Its optional adapter adds `find(id)`.                                        |
| `RecordAdapter`, `AdapterTag`, `FindError`         | Types for the read adapter of a standalone Record Type                                                 |
| `useForm(schema, initial, send)`, `Form`           | A form whose Draft is sent as it is: the Draft, its `submit` action, `outcome`, `result` and `pending` |
| `useDraft(spec, source)`, `DraftSpec`, `Draft`     | A form's values: `field(name)` atoms, `toDto()` to validate and convert, `reset()`                     |

## Model validation

Declare `fields` and a non-empty `writable` list. Only these keys enter `createSchema`, `updateSchema` and `draftSchema`. Override individual fields with `create`, `update` or `draft`. Updates inherit create rules but each field is optional by default. `schema` includes read-only `relations`; `listSchema` describes an array of those values. `querySchema` includes optional `limit`, `offset` and `filterable` fields, with `query` for custom fields.

Use `useDraft(model.draft, seed)` for a create form. Supply the encoded field values, not the decoded values of a transforming Schema. `toDto()` decodes them with `createSchema`. Use a custom `DraftSpec` for other conversions or local inputs. Validate again in the Server Service and use the decoded result, not the original object. See [Conduit's article Model](../../apps/realworld/modules/articles/domain/model.ts).

## Records and adapter operations

Set `id` to a required read field that decodes to a string or number. `atom(id)` returns an `Option` atom. `push(wire)` decodes the read Schema's encoded value and stores the result under its decoded id. `evict(id)` clears the Record. Both return Effects for the current Store, with no SQL access.

Use `.withAdapter({ ... })`, or `.withAdapter(Tag)` to forward to a service, to get a Model with the supplied operations and the same Identity Map. Each operation returns an Effect and preserves the adapter's typed errors and services.

- `find(id)` decodes the adapter's wire result and puts it into the live Store.
- `where(query)` checks decoded query input and returns the adapter's result unchanged. The adapter validates that result and can include totals. `all()` is one `where({})` call, subject to the adapter's default pagination.
- `create(input)` and `update(id, input)` check decoded input, such as the result of `draft.toDto()`, then decode the adapter's wire result. `delete(id)` delegates to the adapter.

Lists and writes do not change Records. After an acknowledged save, push the accepted value in encoded form. Encode it first if you have a decoded result from a transforming Schema. Evict the old id after a rename and the deleted id after an acknowledged delete. If a Loader or list also pushes Records, guard late results separately. See [Conduit's article Record helpers](../../apps/realworld/modules/articles/application/record.ts).

## When a write overtakes `find(id)`

On both a Model and a standalone Record Type, concurrent calls share one adapter request for the same live Store, Record Type and id until `push` or `evict` replaces that slot. Even evicting an empty slot counts. The next `find` starts a new request without waiting for the old one.

If an older request succeeds after its slot changed, all its waiters receive an Effect interruption. They do not receive the old record, and the Store never publishes it. The same rule applies if the **decoded** id differs from the requested id: neither slot is written. Adapter and Schema failures keep their typed errors. Disposing the Store interrupts pending requests.
