---
name: common-review-cycle
owner: common
purpose: "Run a review the plan or the parent skill calls for: dispatch the independent reviewers once, fix or answer every finding, and report the result."
requires: []
---

# common-review-cycle

A workflow run runs this only where its plan marks a stage `review: spec` or
`review: code`, after that stage's last step: the specification review when the
stage changed a story-tree or contract file, and the code review over the
run's whole diff. No other stage of a run is reviewed. A parent skill
invoked by name runs it once, after its last step. Each run reviews its target
against one revision.

The reviewer rules themselves are
`.qfai/assistant/rule/shared-skill-delegation-baseline.md#reviewer-gate-baseline`
and `.qfai/assistant/rule/review-convergence.md`. This step does not restate
them; it is the procedure that applies them.

## Reads

- **The reviewer set.** In a workflow run, each review takes exactly these reviewers,
  each once in that review, with no threshold to judge:
  - one reviewer for its kind: `requirements-reviewer` for the specification
    review, `implementation-reviewer` for the code review of the whole diff;
  - `architecture-reviewer` too, only when the target holds a contract change
    no earlier review of the run read;
  - `product-surface-reviewer` too, only when the target holds a screen change
    no earlier review of the run read: an edit to a UI contract's screen, or
    to the code, tests or styles that render one, or to a path `uiux.surfacePaths`
    declares. An uncertain case counts as a screen change
    (`.qfai/assistant/skill/qfai-implement/references/ui-affecting.md#routing`);
  - no other reviewer. A stage the plan marks with no review gets none.

  A review whose target's only edits resolve the conflicts of a merge or a
  branch update between sides that were each already reviewed gets no
  reviewer. A side is reviewed when it is on the default branch or a review of
  this run or its pull request covered its commits. A resolution that adds
  content neither side had is not conflict-only. The stage report names the
  merge and why no reviewer ran. Where resolving conflicts is the request itself, a
  resolution that touches a story-tree file or a contract is not exempt: it
  gets the code review, and `architecture-reviewer` too for a contract. A
  conflict confined to `decisions.md`, its pages and `open-questions.md` is
  resolved by merging the base, whose union merge keeps both sides' rows; that
  merge edits no row and gets no reviewer. A parent skill invoked by name
  uses the reviewers its own `## Review` section names, such as `qfai-discussion`'s.

  In a workflow run, a code review whose target replaces at most five lines, a
  replaced line counting once, and no line added or removed, each changing
  only a literal value such as a version, a number, a name or a flag in a
  configuration or build file, gets no reviewer. A change to code, tests, a
  story-tree or contract file, a screen or a file's structure is not
  literal-only, and neither is a change that touches permissions, secrets,
  credentials or tokens; a URL, host, registry, image or action reference; a
  dependency or tool version resolved from the network; a workflow trigger; a
  setting that turns a check, lint rule, type check, gate or test on or off;
  any text inside a shell command, script or recipe; or a package's own
  version, or any value a release, tag or publish job reads. The stage report
  and the final report both name the skip, the changed lines and why no
  reviewer ran.

- **The review target.** The specification review: every path and ID the
  stage it follows wrote or changed, and the source it was written from. The
  code review: the run's whole diff against the revision the run started
  from, so the code and tests earlier stages wrote are read with the change note.
- **The latest results the run recorded**, such as the test runs and gate
  results. The review runs no gate of its own.
- **The captures**, when `product-surface-reviewer` reads a UI-affecting
  change: each changed screen at the reviewed revision, as
  `.qfai/assistant/skill/qfai-implement/references/ui-affecting.md` § Evidence
  sets out. A passing test or a clean `validate` is not that evidence. Without
  the captures the reviewer stops before a verdict and names each missing
  capture; the session agent records that review `PENDING`, never `PASS`. The
  review has not happened yet: once the captures exist it is dispatched again,
  and that response is the reviewer's one response.
- **Answers an earlier stage recorded**, when an earlier stage's review already
  answered findings on the same artifact.

## Cycle

1. **Build the request.** Name the scope, the target files and the review
   focus. The reviewer's card is its checklist: its Domain Responsibilities
   apply in full to every review it is dispatched to. A focus adds to them and
   never removes one. The request does not tell a reviewer to check only some
   of them, to look only for conformance to a contract, or not to flag a gap a
   responsibility covers, such as the navigation or a state the screen needs.
   Whether a finding blocks is decided by what a reviewer may demand, never by
   the request. Put the answers an earlier stage recorded on the same artifact into
   this review's request before dispatching reviewers, under
   `.qfai/assistant/rule/review-convergence.md#answered-demands`.
   For the code review, name each test the run recorded `red: ci-deferred`:
   the reviewer reads it against the code before the fix and confirms that
   its assertion fails there
   (`.qfai/assistant/skill/qfai-implement/references/red-admissibility.md#ci-only-test-gate`).
2. **Dispatch.** The session agent sends each reviewer a work order in the
   shared template, never a stage worker. An agent that authored, edited or
   recommended a decision in the reviewed artifact is not its independent
   reviewer. The session report names its authors, editors and decision
   recommenders, and the independent reviewers.
   Each reviewer returns a verdict, `PASS` or `REVISE`, its findings, and
   the Domain Responsibilities of its card it checked, naming each one it
   found not applicable to the target and why, in the shared reviewer
   response template. A response that leaves a responsibility unaccounted for
   is incomplete: it goes back to the reviewer to complete, and the completed
   response is that reviewer's one response.
3. **Address every finding** once: fix it in its owning source with the
   smallest edit that resolves it, or record a reasoned answer beside it, and
   rerun the tests a fix touches. An upstream finding is not repaired here:
   stop under `.qfai/assistant/rule/drift-protocol.md`.
4. **Re-review a behaviour fix** once. A fix that changes behaviour (code, a
   test's assertions or a contract statement, not wording alone) goes back to
   the reviewer whose finding it fixed: each reviewer whose findings had a
   behaviour fix re-reviews the combined diff of those fixes, once, and reads
   nothing else. Fix or answer each finding of that re-review as step 3 says, with no further
   re-review. A fix that changes wording only gets no re-review. No other
   reviewer is rerun.
5. **Complete** once every reviewer has responded, each behaviour fix made
   for a finding of the first review has had its one re-review, and every
   finding is fixed or answered. A finding the author cannot fix goes in the stage's final report;
   a critical decision goes to the user
   (`.qfai/assistant/rule/review-convergence.md#one-review`).

## Writes

- In the stage report: each reviewer's verdict, the responsibilities it checked
  and the ones it named not applicable, the findings, and how each was fixed or
  answered, and for each behaviour fix its re-review's verdict and
  findings.
- For a code review skipped as a small literal-only change: the skip, the
  changed lines and why no reviewer ran, in the stage report and in the final
  report.

## Gate

Every required reviewer responded once, each behaviour fix made for a finding
of the first review had its one focused re-review, every finding is fixed or
answered, and the stage report names each verdict and each answer, or says why
the review dispatched no reviewer. A fix made for a finding of that re-review
gets none (`.qfai/assistant/rule/review-convergence.md#one-review`). Each
response accounted for every Domain Responsibility of the reviewer's card. No review is `PENDING` for missing
captures. For a code review skipped as a small literal-only
change, the stage report names the skip, the changed lines and why, and records
the skip for the final report. A finding the author
cannot fix is in the stage's final report, and a critical decision has gone to
the user.
