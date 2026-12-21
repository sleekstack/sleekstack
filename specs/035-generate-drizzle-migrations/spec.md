# Feature Specification: Generate reviewable Migrations with Drizzle Kit

**Feature Branch**: `develop` (existing branch)
**Created**: 2026-12-13
**Status**: Approved for implementation by explicit maintainer request after the [positive 032 trial](../032-evaluate-drizzle-effect/decision.md).
**Input**: [Roadmap 10.4](../../ROADMAP.md#phase-10-server-orm-and-client-collections). Turn a change to the article definition into a reviewable Migration for the existing Db runner.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Review a proposed change (Priority: P1)

As a maintainer, I want to inspect a proposed change before it affects published articles.

**Why this priority**: A reviewer must be able to distinguish the intended change from unrelated changes or potential data loss.

**Independent Test**: Start from the current Conduit article definition. Add one optional field in a test case and generate a Migration for each supported database without applying it.

**Acceptance Scenarios**:

1. **Given** a baseline matching existing Migrations, **when** the field is added, **then** the reviewer can identify the intended article change, its target and its order after existing Migrations.
2. **Given** a populated database, **when** generation finishes, **then** neither its structure nor its contents have changed.

### User Story 2 - Upgrade a populated site once (Priority: P1)

As an operator, I want the existing upgrade process to keep published work available without repeating completed changes.

**Why this priority**: An upgrade must work for existing installations, not only new sites.

**Independent Test**: Apply the reviewed change to a populated copy of Conduit. Compare articles before and after, then generate again without editing the definition.

**Acceptance Scenarios**:

1. **Given** articles from two authors with and without tags, **when** the existing Db runner applies the Migration, **then** the original articles, authors and tags remain readable and the new field is available.
2. **Given** the unchanged definition, **when** generation runs again, **then** it reports no change and produces no additional Migration.
3. **Given** the successful upgrade, **when** the runner runs again, **then** it does not reapply the completed change.

### Edge Cases

- A matching initial baseline must not propose recreating existing tables.
- If the intended change cannot be distinguished from a destructive operation, require review rather than silently applying it.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Drizzle Kit generation MUST present a reviewable change for the selected database without changing the live database or rewriting prior Migrations.
- **FR-002**: The result MUST work with the existing Db runner in the correct order without a separate upgrade process.
- **FR-003**: The additive example MUST preserve all existing article fields, identities, author links and tags.
- **FR-004**: Unchanged definitions MUST produce no new Migration. Repeated application MUST skip completed work.

### Key Entities

- **Article definition**: The expected article fields before and after the reviewed change.
- **Migration**: An ordered change reviewed before application and tracked by the existing upgrade process.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In both environments, a reviewer identifies the one requested change and no unrelated changes. Generation alone alters zero stored records.
- **SC-002**: After each upgrade, 100% of the original articles match their previous content and relationships. A new article can use the added field.
- **SC-003**: A second generation and a second upgrade produce zero new changes in both environments.

## Assumptions

- Use the 033/034 table definitions. Run equivalent cases on populated SQLite and Postgres copies. The optional field is a test example, not a new product requirement.
- Existing Migrations remain authoritative. Automatic approval, production deployment and a replacement Migration generator are outside scope.
