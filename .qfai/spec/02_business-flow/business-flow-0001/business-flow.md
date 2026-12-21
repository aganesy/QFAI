# BF-0001: Develop and verify a QFAI project

## Purpose

Take a project need through discussion, story and contract authoring,
implementation with its acceptance tests, verification and a report. The
current story tree and contracts are the execution source; discussion records
the decisions that led to them.

## Flow

```mermaid
flowchart TD
  Need[Project need] --> Discuss[Discuss scope and open decisions]
  Request[Free-text change request] --> Route[Pick the work type, take its plan and announce it]
  Route -->|Plan with a specification stage| SDD
  Route -->|Plan with no specification stage| Implement
  Discuss --> SDD[Author flows, stories, criteria and contracts]
  SDD --> Validate{Current story tree valid and decisions closed?}
  Validate -->|No| Repair[Resolve finding in owning artifact]
  Repair --> Validate
  Validate -->|Yes| SpecReview[Review the specification change]
  SpecReview --> Implement[Make the planned change, with acceptance tests and EX-scoped TDD cycles where the plan holds them]
  Implement --> CodeReview[Review the whole diff]
  CodeReview --> Gate{All repository gates pass?}
  Gate -->|No| Repair
  Gate -->|Yes| Report[Produce validation and delivery report]
```

## Alternate and exception paths

- Missing usable discussion source stops SDD until the source is supplied.
- An open product decision returns to discussion and SDD before implementation.
- UI-bearing work, including CLI-only interactions, requires screen contracts.
  A visual prototyping surface also requires root `DESIGN.md` and a
  user-confirmed prototype. A CLI-only surface requires neither `DESIGN.md`
  nor a visual prototype.
- When a reviewed specification change needs visual prototyping, the change is
  prototyped until the user confirms the prototype, and only then implemented.
  Work that needs no visual prototyping goes from the specification review
  straight to implementation.
- A failed validation, review or gate returns to the artifact that owns the
  finding. Completion is reported only after the relevant gate passes.
- A free-text change request in mode `active` is planned by `qfai-run` with
  `npx qfai workflow plan`, and the session follows the planned stages with no
  stage typed by the user. A critical decision and each release wait for
  the user's approval. An example a defect repair needs, which conflicts with
  nothing in the specification, is appended under its existing criterion
  without asking; one that would conflict waits for the user's answer. Text
  that is not a request, or a mode of `off` or `shadow`, is not planned.
- The session picks one of five work types from the request: `fix`, `change`,
  `upkeep`, `decide` or `release`. A question, an investigation or an
  operation on finished work gets no plan. A triage step changes no product
  file: its only tracked writes are the run's deliberation record and the
  `open-questions.md` rows the run wrote, which its last step commits locally
  without pushing, and an approval row `qfai-run` records in `decisions.md`
  before a hand-off. A step result showing the work is of another type moves
  it to that type's plan.
- The `decide` plan ends at `triage-close`, records a decision or a split
  and reaches no implementation.
- The `release` plan prepares a release, a backport or its notes and asks the
  user for the release approval before its last stage.
- A request to write the acceptance tests of a flow is `upkeep`, whose
  `implement-acceptance` writes the bodies of the empty acceptance tests.
- A scope change discovered after an accepted implementation item follows the
  drift protocol through SDD before another item is selected.
- Graph exploration uses project-local CodeGraph and Graphify CLIs. Their
  integration registers and launches no MCP server; unrelated project MCP
  settings remain intact.
