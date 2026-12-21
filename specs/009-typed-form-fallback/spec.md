# Feature Specification: Typed Form fallback and field errors

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 6.1 (extends 2.8). Show registration errors beside the affected inputs after a redirect. Convert non-text fields only by explicit rules.
**Dependencies**: None.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Correct a rejected registration (Priority: P1)

As a Conduit visitor without JavaScript, I want to know which details to change without exposing my entries in a link.

**Why this priority**: A general failure message does not tell a visitor which of several fields failed.

**Independent Test**: Start with an existing account. Disable JavaScript, submit its username and email with a distinct test password at `/register`, then retry with unused details.

**Acceptance Scenarios**:

1. **Given** both details are taken, **when** the browser follows the redirect, **then** the username and email inputs each explain that the value is taken, the password is blank and no account was created.
2. **Given** only the username is taken, **when** the visitor submits, **then** only the username has an error. No redirect or destination address contains any entered value, even in encoded form.
3. **Given** a fresh set of valid details, **when** the visitor resubmits, **then** Conduit creates one account, signs the visitor in and returns them to Home without old errors.

### User Story 2 - Keep feedback private (Priority: P1)

As a visitor, I want a shared registration link to open a clean form for someone else.

**Why this priority**: Registration can fail before the visitor has a Session.

**Independent Test**: Use two signed-out browsers. Submit a blank password in one and open the returned address in the other.

**Acceptance Scenarios**:

1. **Given** a blank password and otherwise valid details, **when** the first browser returns, **then** the password input explains the missing value without repeating any entry.
2. **Given** that address, **when** the other browser opens it or the first visitor starts a fresh registration, **then** neither sees the previous submission's field errors or data.
3. **Given** registration reaches its Rate limit, **when** the visitor returns, **then** a form-level message explains the refusal without blaming an input.

### User Story 3 - Submit numbers and choices as intended (Priority: P2)

As a form author, I want to declare which fields represent numbers or choices so ordinary text stays intact.

**Why this priority**: Guessing a field's meaning can change a username or turn an invalid choice into consent.

**Independent Test**: In Conduit, register the available username `007` and check its spelling. In package tests, submit a form with a declared count and checkbox alongside that text.

**Acceptance Scenarios**:

1. **Given** an explicit integer conversion and a checkbox that maps `on` to true and absence to false, **when** the count is `12` with the box checked and then unchecked, **then** both submissions deliver the number 12 and the respective choices. Text `007` stays unchanged.
2. **Given** the same rules, **when** the count is `12x` or blank, or the checkbox sends `maybe`, **then** the corresponding field reports an error and the requested action does not run.

### Edge Cases

- A missing required count fails. An absent checkbox means false only if its declaration says so.
- Two values for a single count fail rather than silently choosing one. A nested field error belongs to its full field path.
- A forged error label cannot supply message text. An external return address cannot take a visitor off site.
- Existing login, comment and follow forms still accept their named fields. With JavaScript active, registration submits once through its usual action.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Form fallback MUST validate named fields against the declared input Schema before the action runs. It MUST preserve text and nested fields and use only explicit Schema conversions for numbers and checkboxes.
- **FR-002**: Invalid, ambiguous or missing required inputs MUST prevent the action and produce field errors distinguishable by field path and reason without interpreting message text.
- **FR-003**: After a failed registration redirect, Conduit MUST show each reported field error beside its input and reserve form-level feedback for failures unrelated to a field.
- **FR-004**: Form fallback MUST NOT put passwords, submitted data or messages containing them in any address. It MUST leave passwords empty and restrict feedback to the submitting visitor and attempt, outside shared content.
- **FR-005**: A successful retry MUST clear prior feedback and honor the existing local return destination. Existing same-site checks, request limits, text forms and scripted submissions MUST retain their behavior.

### Key Entities

- **Form submission**: One attempt with named values and the declared rules for each field.
- **Field error**: A reason associated with a field path for that attempt, separate from the rejected value.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: In all three registration failures (two taken details, one taken detail, blank password), visitors see exactly the affected fields on the first return and can register in one corrected attempt.
- **SC-002**: Across those attempts, zero entered values appear in addresses and zero field errors transfer to a second visitor or fresh form.
- **SC-003**: Both valid choice cases preserve the count and text exactly. All five invalid cases (malformed, blank, missing or repeated count and unknown choice) cause zero actions.
- **SC-004**: Login, commenting, following and scripted registration each succeed once per valid submission in four separate checks.

## Assumptions

- Existing Conduit registration rules determine which fields fail. Restoring submitted values is not required.
- The count and checkbox are package test examples, not new registration fields. File submissions belong to Roadmap 6.2.
