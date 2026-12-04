# Deliberation record: reusing UI research in prototyping and implementation

> This record is history: it keeps how this run reached its choices, twists and reversals included.
> It is not the current state. The story tree, `decisions.md` and `open-questions.md` are, and they win where this record disagrees.
> It is not read end to end: search its option cells for the option you are about to choose, and read only the rows that match.

## Subject

Close the gaps between UI research and prototyping: the gap research `prototyping-grill` runs does not use the UI research brief, the visual reference survey and the brief land findings in UI contract parts a Markdown UI contract no longer has, and adopted UI research is not kept for later runs.

## qfai-run

### Interview

| Background | Option 1 | Option 2 | Option 3 | Option 4 (other) | Chosen option number |
| ---------- | -------- | -------- | -------- | ---------------- | -------------------- |
| Scope of the fix: the brief gap is tracked nowhere, while the landing gap overlaps the open requests for a research home and for research that feeds the catalogues | Fix the brief gap now and add the landing gap to the catalogue request as a comment | Fix both gaps, the landing gap minimally | Take in the research home and the catalogue feeding as well, starting with a discussion | | 3 |

### Agent decisions

| Background | Option 1 | Option 2 | Option 3 | Option 4 (other) | Chosen option number |
| ---------- | -------- | -------- | -------- | ---------------- | -------------------- |

## discussion

### Interview

| Background | Option 1 | Option 2 | Option 3 | Option 4 (other) | Chosen option number |
| ---------- | -------- | -------- | -------- | ---------------- | -------------------- |
| Where adopted UI research is kept for reuse; DEC-20261127061756 keeps UI catalogues in `.qfai/catalog/` outside the story tree and leaves screen composition to prototypes, which overturns the earlier choice of a sources register in the specs directory | A tracked research register in `.qfai/catalog/`, one entry per screen type or component with its sources and its applied, rejected and deferred findings, which `prototyping-grill` reads before researching | Local files under `.qfai/report/research/` only, untracked | `<paths.specsDir>/04_catalog/sources.md`, as first chosen | | 1 |
| Which UI research brief axes the gap research of `prototyping-grill` must fill; axes 5 and 6 stay not applicable until QFAI ships guidance for them | Axes 1 to 4: pattern, accessibility, catalogue and domain analogues | Axes 1 to 3 only | Keep the free-form research summary without the brief | | 1 |
| Where adopted section-pattern, component and accessibility findings of the discussion-stage survey and brief land, since a Markdown UI contract has no `structure` group or elements | The research register; colour, typography and motion findings stay Do and Don't points of `DESIGN.md` | The deliberation record only, which prototyping does not read | A new section of the Markdown UI contract naming adopted patterns and components | | 1 |
| The register's format and name | One YAML file, `.qfai/catalog/ui-research.yaml`, with entries and a source list shaped like the research summary's `sources` | A Markdown table, `.qfai/catalog/ui-research.md` | One Markdown file per subject under `.qfai/catalog/research/` | | 1 |
| When a register entry covers a gap, so that only uncovered or stale entries are researched again | The entry exists and each versioned source matches the installed version in its breaking part, as the Version Rule compares | The same, and the entry was last verified within two years | Any entry covers its subject | | 1 |
| How far `qfai validate` checks the register, which it skips where no register exists | New warnings for a malformed register, a finding whose source ID resolves to no source, and a source missing its location or date; no version comparison | Shape only | No check and no contract change | | 1 |
| Which stage writes discussion findings into the register, since a discussion writes only its record and open questions and prototyping reads no record | The specification stage copies them from the record when it writes `DESIGN.md`; `prototyping-grill` writes the findings its own research applied | The discussion interview writes them directly | Only `prototyping-grill` writes the register | | 1 |
| The user confirmed the design on the confirmation sheet; whether to implement it in this project | Approve implementation, re-planned as a feature route in one pull request covering the story tree, the contract, the shipped rules and steps, the validate code and tests | Record the design and defer implementation | | | 1 |

### Agent decisions

| Background | Option 1 | Option 2 | Option 3 | Option 4 (other) | Chosen option number |
| ---------- | -------- | -------- | -------- | ---------------- | -------------------- |
