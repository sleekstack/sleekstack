# Feature Specification: Field types and field rules on a Model

**Feature Branch**: `develop` (existing branch, feature 038)
**Created**: 2026-12-17
**Status**: Draft, awaiting review
**Module**: `model-fields` in the [capability map](../capability-map.md)
**Input**: Give Models datetime, boolean and JSON fields, and let a field declare its own limits and checks once.

## Objective

An app builder declares a field's type and rules on the Model, and every write follows them: the form in the browser, the REST body and the Repository. Today a Model holds only text, integers, choices and keys. Conduit stores comment dates as text, parses a Saved draft's tags by hand, repeats "can't be blank" on each Record Type, and accepts a title of any length.

## Clarifications

### Session 2026-12-17

- Q: Should feature 038 let Conduit readers turn off the weekly digest in Settings? → A: Yes. Add the digest setting and boolean fields in feature 038. Keep the digest on for existing accounts unless they turn it off.
- Q: What does app code hold for a datetime? → A: A validated ISO 8601 string normalized to UTC with millisecond precision, for example `2026-12-17T10:00:00.000Z`.

## User Scenarios & Testing

### User Story 1 - Refuse a bad title everywhere (Priority: P1)

An author types a title that is blank or far too long. Conduit says so beside the field, in the author's language, and publishes nothing.

**Why this priority**: The rule is written apart from the Model today, so a Generic view over a table accepts any text.

**Independent Test**: Submit the same titles through the editor, the form without JavaScript, and REST. Read an older article whose title breaks the rule.

**Acceptance Scenarios**:

1. **Given** a title of 200 characters, **When** it is published, **Then** it is accepted. At 201, it is refused under `title` in the editor and with 422 over REST, and no article is created.
2. **Given** a blank title, **When** it is published or saved as an edit, **Then** the message is still "can't be blank", in German on `/de`, and both REST and the editor report every wrong field at once.
3. **Given** an article stored before the rule with a 300 character title, **When** a reader opens it, a list includes it or its author edits only the body, **Then** it works. Saving that title again is refused.
4. **Given** an unfinished Saved draft with a blank or overlong title, **When** the editor autosaves, **Then** the draft is kept. Only publishing applies the rule.

### User Story 2 - Keep dates and lists as what they are (Priority: P1)

A reader sees the right date on every comment, and an author gets back the tags they saved. The app code handles dates and lists, never their stored form.

**Why this priority**: Later modules filter, order and page by date, so dates need one meaning on both Dialects.

**Independent Test**: Migrate a database that already holds comments and Saved drafts, then compare every value before and after on SQLite and Postgres.

**Acceptance Scenarios**:

1. **Given** comments written before the Migration, **When** it has run, **Then** REST returns the same `createdAt` and `updatedAt` strings as before, in the same order.
2. **Given** a Saved draft with three tags, one containing a quote and one an emoji, **When** the editor reopens it, **Then** the same three tags appear in order, and `drafts.ts` neither parses nor writes JSON text.
3. **Given** a time that names no real moment, such as 30 February, **When** it is written, **Then** it is refused.
4. **Given** the same moment stored on both Dialects, **When** app code reads it, **Then** both reads return the same UTC ISO 8601 string with three fractional-second digits and a trailing `Z`.
5. **Given** a query a Repository writes itself, **When** it selects a date, a boolean or a list, **Then** the value is the same kind its type states, as with the default operations.

### User Story 3 - Stop the weekly digest (Priority: P2)

A reader who follows authors gets a weekly mail and cannot turn it off. A checkbox in Settings lets them.

**Why this priority**: Readers need a way to stop the email. The digest setting gives Conduit a use for boolean fields.

**Independent Test**: Two accounts follow the same author. One turns the digest off. Run the schedule.

**Acceptance Scenarios**:

1. **Given** an existing account, **When** the Migration has run, **Then** its digest is on, as today.
2. **Given** one reader with it off and one with it on, **When** the digest runs, **Then** only the second is mailed. A digest already queued for the first is not sent.
3. **Given** the checkbox, **When** it is cleared and saved with or without JavaScript, **Then** it stays cleared after a reload. RealWorld's REST user answer does not change.

### Edge Cases

- Null stays null for every field type. A nullable field's rules apply only to a value that is present.
- `false` and an empty list are values, not missing ones, in a filter, an insert and a default.
- A JSON field whose stored value does not match its declared shape fails the read as a defect naming the table and field, as a wrong column does today.
- A query an app writes itself with Kysely does not run the rules. The guide says so.
- Two times in one second keep their millisecond order.

## Requirements

### Functional Requirements

- **FR-001**: A Model MUST be able to declare datetime, boolean and JSON fields, each with the existing null option. JSON MUST state the shape of its value. A boolean MUST accept a default.
- **FR-002**: A field MUST be able to declare rules with their messages: required text, minimum and maximum length, smallest and largest number, a pattern, and an app's own check.
- **FR-003**: Rules MUST apply to writes and MUST NOT apply to reads. An update MUST check only the fields it changes.
- **FR-004**: A Serializer, and a Record Type built from one, MUST use a field's rules for create and update without repeating them. A Record Type MUST still be able to replace a field's rule.
- **FR-005**: A refused write MUST report every wrong field by name with its message before any row changes. A value that reaches a Repository unchecked and breaks a rule MUST remain a defect.
- **FR-006**: A field's value MUST have one type and one meaning in the default operations, a Repository's own queries, `serialize`, and on both Dialects.
- **FR-007**: A datetime MUST represent one exact moment to the millisecond. App code MUST receive a validated ISO 8601 string normalized to UTC with exactly three fractional-second digits and a trailing `Z`. Ordering and equality MUST follow time on both Dialects.
- **FR-008**: `sleekstack make:migration` MUST write the columns for the new types on both Dialects. Adding or changing a rule MUST NOT ask for a Migration.
- **FR-009**: Conduit MUST take its blank and length rules for articles and comments from its Models. Its REST answers and messages MUST stay as they are, except the new refusal of an overlong title.
- **FR-010**: An existing Model MUST keep working with no change.

### Key Entities

- **Field rule**: A condition a new value must meet, with the message shown when it does not. Belongs to a Model's field. New term for `CONTEXT.md`.
- **Comment**: its two dates become datetimes.
- **Saved draft**: its tags become a JSON list.
- **Account**: gains whether the weekly digest is wanted.

## Interface sketch

For review of the direction only. The plan settles names and types.

```ts
export class ArticleModel extends Model<ArticleModel>()('articles', {
  id: field.id(),
  title: field.text({ required: "can't be blank", max: 200 }),
  // ...
}) {}

createdAt: field.datetime(),
digest: field.boolean({ default: true }),
tagList: field.json(Schema.Array(Schema.String)),
```

## Success Criteria

### Measurable Outcomes

- **SC-001**: The limit is written once in Conduit. The editor, the form without JavaScript and REST give the same verdict for titles of 0, 1, 200 and 201 characters.
- **SC-002**: The article with a 300 character title loads in its page, in a list and in the editor, with zero failed reads.
- **SC-003**: On SQLite and Postgres, every comment date and draft tag list is equal before and after the Migration, and the same test file passes on both.
- **SC-004**: `JSON.parse` and `JSON.stringify` no longer appear in `drafts.ts`, and no `requiredText` override remains on the article and comment Record Types.
- **SC-005**: With one reader opted out of two, a digest run sends exactly one mail.
- **SC-006**: Every existing test of `model`, `record`, `start` and Conduit passes, changed only where this spec changes behavior.

## Testing Strategy

- Package tests in `packages/model/src/__tests__` and `packages/record/src/__tests__`: each type and rule, reads against writes, generated columns for both Dialects. Type tests cover values, inserts and own queries.
- Conduit tests in `apps/realworld/test`: the scenarios above, on both Dialects where rows are involved.

```sh
pnpm turbo run test typecheck --filter=@sleekstack/model... --filter=@sleekstack/record...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

## Boundaries

These add to the [shared boundaries](../capability-map.md#shared-by-every-module-spec).

- **Always**: run the new Migration on a populated copy on both Dialects. Keep `@sleekstack/model` free of a driver in the browser.
- **Ask first**: a limit on any field besides the article title. A new setting beyond the digest.
- **Never**: shorten or reject stored data to fit a rule.

## Out of Scope (Deferred)

- Database checks for rules, and indexes: `model-constraints`.
- Generated type changes, and turning the article, account and draft dates into datetimes: `migration-changes`. Here one Migration written by hand converts the comment dates and draft tags.
- Filtering by range or inside JSON: `query-operators`.
- Other field types: `more-field-types`.
- Setting a date automatically on create or update. Conduit writes its dates from the test clock, and no one has asked for it.
- Limits in the OpenAPI document. Conduit's request Schemas accept any text on purpose, so the service can answer by field.

## Assumptions

- 200 characters is long enough for a Conduit title. Length is counted as a browser's `maxlength` counts it.
- Postgres uses its own datetime, boolean and JSON column types. SQLite stores text and 0 or 1.
- Conduit's database can be migrated in one step, with no older server running beside it.

