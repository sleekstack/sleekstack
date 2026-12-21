# Feature Specification: Nested writes

**Feature Branch**: `develop` (existing branch, feature 046)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `nested-writes` in the [capability map](../capability-map.md)

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: Which layer validates and which saves? → A: The Serializer validates (`nested(model, field)` checks each value with the related Model's insert Schema, at its index), so a refused value is a 422 before any write; the Repository saves (`relate`, a `through` relation by a unique field) in one transaction. Splitting them keeps the browser-safe Serializer free of SQL.
- Q: Which relations can be written? → A: `through` relations, by a unique field of the target: tags by name. `one` and `many` rows are written by their own Repository.
- Q: What does Conduit refuse? → A: A tag over 100 characters, a rule on `TagModel.name`. No blank rule: Conduit still drops blank tags, as RealWorld expects.

## Requirements

- **FR-001**: `nested(model, field)` and `defineSerializer`'s `nested` MUST read the values and check each on create and update.
- **FR-002**: `Repository.relate(owner, name, values, { by })` MUST store new targets, reuse stored ones and replace the owner's links in one transaction.
- **FR-003**: Conduit MUST save an article's tags with it through `relate`, and refuse a too-long tag with 422, saving neither.

## Success Criteria

- **SC-001**: Package tests cover `nested` validation at the index, and `relate` on both Dialects: reuse, replacement, empty list, a refused value and unknown relations.
- **SC-002**: A Conduit test refuses a 101-character tag on publish and on edit, with no article or tag stored and the old tags kept.
