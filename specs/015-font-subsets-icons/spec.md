# Feature Specification: Font subsets and touch icons

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 7.3. Keep German text readable while Conduit's fonts load and supply correctly sized home-screen icons from the existing site icon.
**Dependencies**: None. The existing self-hosted fonts and Site files from 2.10 and 2.11 provide the starting point.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Read German text while fonts load (Priority: P1)

As a Conduit reader, I want to read German titles immediately and keep my place when the intended typeface appears.

**Why this priority**: A missing character can change a word. A change in line height can move the next article under the reader's pointer.

**Independent Test**: On `/de`, use the title “Titel: Ä Ö Ü ä ö ü ß” (bold 700) and description “Text: Ä Ö Ü ä ö ü ß” (regular 400). Supply separate basic and German ranges for each weight. Check every glyph in each field before loading, after loading and with each subset failed separately. Compare text positions before and after loading.

**Acceptance Scenarios**:

1. **Given** basic and German subsets for each of weights 400 and 700, **when** the German feed opens, **then** each file advertises its own range. Verify “Ä Ö Ü ä ö ü ß” separately in each weight before loading, after loading and on each single-file failure. The Fallback face covers unavailable glyphs and the intended face covers loaded glyphs.
2. **Given** delayed fonts, **when** the preview first appears, **then** the Fallback face displays readable text. After loading, the preview retains its line count and the next preview stays in place within the stated tolerance.
3. **Given** a complete font supplied without ranges, **when** a reader opens the English feed, **then** the full face remains available without a new character restriction.

### User Story 2 - Save Conduit to the home screen (Priority: P2)

As a reader, I want to recognize Conduit by the same site icon when I save a shortcut.

**Why this priority**: A missing or wrongly sized file can leave the shortcut with a generic image.

**Independent Test**: Open the built Conduit home page. Follow every touch icon link and compare each picture with the existing site icon and the dimensions on the link.

**Acceptance Scenarios**:

1. **Given** requested sizes of 152 and 180 pixels, **when** the built home page loads, **then** it offers both touch icons. Each link opens a square PNG of exactly the stated size showing the Conduit artwork.
2. **Given** the existing site icon changes before a new build, **when** a reader opens the new build, **then** all advertised touch icons show the updated artwork and the original site icon remains available.

### Edge Cases

- If a subset fails to load, its characters remain readable through the Fallback face. A missing range declaration must not inherit another file's range.
- Check regular and bold text separately. A subset for one weight must not change another weight's coverage or fallback measurements.
- Repeated requests for one icon size produce one link. A missing source or unreadable output must not result in a successful build advertising a broken icon.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Conduit MUST publish the supplied `unicode-range` (the characters covered) for each font subset in development and in the built app. Files without ranges MUST retain their existing coverage.
- **FR-002**: The supplied faces MUST display German uppercase and lowercase umlauts and sharp s. The Fallback face MUST keep those characters readable during delay or failure.
- **FR-003**: Subsets MUST preserve the family's fallback measurements for ascent, descent and line gap. The reference feed MUST meet the position tolerance in SC-002.
- **FR-004**: Conduit MUST generate a square PNG from the existing site icon for each distinct requested touch icon size and link it as an `apple-touch-icon` with its actual dimensions. It MUST preserve the original icon.
- **FR-005**: Every linked touch icon in the built app MUST open as a readable PNG of the declared width and height. Missing, unreadable or mismatched output MUST fail verification and identify the affected size.

### Key Entities

- **Font subset**: A supplied part of a face and weight with a declared set of characters.
- **Fallback face**: An installed face adjusted to match the self-hosted family's measurements while it loads.
- **Touch icon**: A square image of the site icon for a saved shortcut.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All seven characters “Ä Ö Ü ä ö ü ß” are readable in both regular 400 and bold 700 before loading, after loading and on each single-file failure. Check all 14 character-weight pairs in every state. No character appears as a missing symbol.
- **SC-002**: At a fixed 390-pixel viewport, switching from fallback to the supplied fonts changes zero line counts in the test preview and moves the next preview by at most one pixel.
- **SC-003**: Every advertised shortcut image opens, matches the current artwork and measures exactly as advertised. In the two-size example, both links pass after each build. A missing file and a wrong-size file are both detected.

## Assumptions

- The owner approved offline generation from the two licensed local Source Sans Pro 2.045 originals. Distribute the modified files as Conduit Sans under OFL 1.1, preserving the originals, copyright and license. Each weight must retain exactly the original coverage with no overlap. Neither the framework nor the app splits fonts at build time or runtime. No translations or remote font provider.
- The example sizes and one-pixel tolerance are acceptance conditions. Compare the same browser, zoom, content and viewport. The existing site icon is the only artwork source.
