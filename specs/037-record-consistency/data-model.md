# Data model: Record consistency

These are existing runtime objects. No persisted fields change.

## Model (US1)

| Field           | Rule                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `Slot.value`    | Optional decoded record for one Store, Record Type and string id. A push or eviction replaces the state object, even for an empty eviction. |
| `Call.snapshot` | Reference to the slot state at lookup start. Only identical state in the same slot permits sharing and ingestion.                           |
| `Call.result`   | One Deferred exit shared by this call's waiters. Only the current call may remove its entry.                                                |
| `Record.id`     | Decoded string id must equal the requested id before ingestion.                                                                             |

`Call` names the in-flight map entry. The Store owns the map and scope. A change makes a pending call obsolete without immediately ending its transport. A decoded obsolete success interrupts. A failure retains its type. Disposal interrupts pending calls.

## Conduit (US2, US3)

| Field            | Rule                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `Article.slug`   | String used as the Article record id. On update, compare the previous slug with the returned slug.                       |
| `Order.acked`    | Per-Store map from slug to last acknowledged write tick. An absent entry acts as negative infinity.                      |
| `Load.startedAt` | Start tick from list execution or the Loader stamp. Push a row only when its slug's acknowledgement is strictly earlier. |
| `Order.pushed`   | Weak set of Loader result objects already entered in this Store. Enter each object once.                                 |
| `Order.slugs`    | Set of pushed slugs used by the existing bulk eviction path. Not a permanent list of retired ids.                        |

`Load` names the timing information, not a new wire type. An edit stamps and pushes one slug. A rename stamps both at one tick, evicts the previous record and pushes the saved one. A successful deletion stamps and evicts one slug. A refusal changes neither stamp nor record. A later load can populate the same slug again.
