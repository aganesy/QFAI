---
name: prototyping-loop
owner: qfai-prototyping
purpose: "Build and review one prototype lineage per UI contract and screen, and put each reviewed prototype to the user until they confirm it."
requires: []
---

# prototyping-loop

The build and review loop. Each iteration builds a prototype under root
`DESIGN.md`, has it reviewed, and puts it to the user. The loop ends when the
user confirms the prototype, or when a restyle with nothing to fix stops before
iteration 00; until then it runs another iteration on the user's answer. No
command, score or check decides that the loop is done.

## Reads

- `.qfai/prototype/grilling.md`, which `prototyping-grill` wrote.
- The UI research register entries the gap-check lines of `prototyping-grill`
  name, from `.qfai/catalog/ui-research.yaml`, as
  [UI research findings](#ui-research-findings) says.
- The UI contracts in scope and root `DESIGN.md` (read-only).
- The references below.

## Writes

- `.qfai/prototype/iter-NN/index.html` (the generator), and in a `restyle`
  loop the project's stylesheet and motion files it restyles.
- `.qfai/prototype/iter-NN/review.json` and
  `iter-NN/<ui-contract-id>/<screen>.review.json` (the reviewer); in an
  iteration with variants, the same files under `iter-NN/variant-<id>/`.
- `.qfai/prototype/progress.md` (the session agent).
- In a `restyle` loop, `.qfai/prototype/baseline/<ui-contract-id>/<screen>.txt`
  (the session agent), before iteration 00, and the audit lines and
  `restyleLevel` in `progress.md`.
- The session rows of `.qfai/prototype/grilling.md`.

## Required References

- `.qfai/assistant/skill/qfai-prototyping/references/iteration-loop.md` — the
  iteration, its files, and when the loop ends
- `.qfai/assistant/skill/qfai-prototyping/references/generator-prompt.md` —
  generator system prompt, the Tailwind 4 page head and the token rules
- `.qfai/assistant/skill/qfai-implement/references/ui-affecting.md#plain-text-in-ui-source`
  — the one copy of the procedure for a plain text, which the generator
  applies to every text it writes
- `.qfai/assistant/skill/qfai-prototyping/references/reviewer-prompt.md` —
  reviewer schema, the four UX axes, layout anti-patterns,
  `designMdViolations`, pivot rules
- `.qfai/assistant/skill/qfai-sdd/references/design-anti-patterns.md#copy-that-adds-no-meaning`
  — the three patterns the reviewer applies under its criterion on explanatory
  text. Pass this section to the reviewer; the rest of that list is read where
  the design direction is reviewed.
- `.qfai/assistant/skill/qfai-prototyping/references/review-payload-schema.md`
  — the closed per-screen payload
- `.qfai/assistant/skill/qfai-prototyping/references/stress-checks.md` — the
  five checks the reviewer makes at the edges the contracts and the component
  catalogue name. Pass it to the reviewer in every iteration that has no
  variants, and never to a variant's reviewer.

## Delegation Scope Table

The session agent generates, implements and builds; `product-surface-reviewer`
reviews, started from a fresh context and a black-box brief, never with the
session's conversation. The reviewer operates Playwright during the assessment
and returns its review payloads; it has no write access, so the session agent
writes them. There is no fixed capture identity: a screenshot is taken by
whoever needs it.

| Work                                          | Owner                      |
| --------------------------------------------- | -------------------------- |
| Generation and implementation                 | The session agent          |
| Live Playwright review and evaluation scoring | `product-surface-reviewer` |
| Build                                         | The session agent          |

Record `targetIterations`, `evaluationAxesSource`, `delegationMap` and
`plannedAt` in `.qfai/prototype/progress.md` before the first review.
`targetIterations` is an estimate of the iterations before the user confirms;
the loop does not stop at it. Report an
assignment that gives review scoring to the session agent, or generation to
the reviewer, before either runs.

## Iteration kind

Record `iterationKind` in `progress.md` beside `targetIterations` and the
other planning fields. The kind comes from the request, as preflight took it:
`prototype`, the default, or `restyle` when the request changes only the
styles and motion of screens the project already runs, keeping their screens,
fields and behaviour. A `restyle` iteration is the live app restyled in place.
The generator edits the project's stylesheet and motion entry points and
writes `iter-NN/index.html` as a list of the live routes in scope, one link
per declared screen. Each link carries the route's absolute URL and the setup
it needs, such as a login or seed data. The live app is already running at
preflight, and the build owner keeps it running, so each link answers and the
reviewer drives those routes directly.

A restyle's edits are product code. The route's implement stage carries them:
there they are change-noted, gated, tested and committed. So a restyle needs a
scope that includes the implement stage. A request extracted with the
qualifier `restyle` is planned with only such scopes.

If the route's scope has no implement stage, stop and ask the user to re-plan
before iteration 00.

### Before a restyle edits anything

The session agent does two things before iteration 00 changes a file:

1. **Baseline.** Open each in-scope live route with the setup its link names
   and save the text the screen shows to
   `.qfai/prototype/baseline/<ui-contract-id>/<screen>.txt`. Capture it twice
   and leave out only text that differs between the two captures, such as a
   clock. The reviewer of every restyle iteration compares the route with it.
2. **Audit.** Read the rendered routes against
   `.qfai/assistant/skill/qfai-sdd/references/design-anti-patterns.md` and
   root `DESIGN.md`, one line per finding with the screen and the place it
   sits. Record `restyleLevel` in `progress.md` beside `iterationKind`, with
   the audit lines under it. The level is the session agent's judgement of
   those lines:

   | Level      | When                                                    | What the restyle changes                                                                                       |
   | ---------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
   | `full`     | Many patterns across several aspects                    | Every aspect the stylesheet and motion reach                                                                   |
   | `targeted` | A few patterns on screens that are otherwise deliberate | Only what the audit found; the palette, type and layout stay, and larger ideas go to the report as suggestions |
   | `none`     | No pattern                                              | At most three refinements, each with exact values; only those the user accepts, listed in `progress.md`        |

   Every level stays within the root `DESIGN.md` tokens: a fix that needs a
   value `DESIGN.md` does not declare is reported as a `DESIGN.md` change, not
   made.

Put the audit and the level to the user before the first edit, so they can
steer it. A screen that is already good is not changed to be different: at
`none`, iteration 00 applies only the refinements the user accepted, and
when the user accepts none, the run ends there as **Stopped**, with no edit
and no handoff; the route's later stages then change nothing, and the final
report says the screens were left as they were. Under a no-question mode, the
level is taken as an assumption the report names; at `none` nobody can accept
a refinement, so the run stops before iteration 00.

The baseline is written afresh each run, replacing the files of the last one.
It holds the live app's text, which can be real customer data: like the rest
of `.qfai/prototype/`, it is a working file and is not committed.

## Run scope

Each run records `runScope` in `progress.md` afresh, beside `iterationKind`,
before its first iteration, overwriting any earlier one. When `grilling.md`
has a non-empty `## Run scope`, it holds three lists: the in-scope screens, the in-scope
components, and the render-check screens, each the other screen that renders
an in-scope component, named `<ui-contract-id>/<screen>` with that component.
Find them in the `final/handoff.json` `procurement` rows and in
`final/index.html`. Otherwise `runScope` is recorded as absent.

The run's first iteration is the first one after that record. It treats no
earlier run's review or confirmation as its prior review or the user's last
answer: those start with this run.

- The run's first iteration starts from a copy of `final/index.html`. Each
  later one builds on the previous iteration, whose out-of-scope parts are
  still `final/`'s. Either way only the in-scope screens and components change,
  and a `pivot` applies only inside the scope.
- The reviewer reviews the in-scope screens in full and, on a render-check
  screen, only that the component renders there. No other screen is opened.

With `runScope` absent, every screen is in scope and nothing here applies.

## Variants

Record `variants` in `progress.md` with the planning fields above, before the
run's first iteration: `A, B` or `A, B, C` when the direction is open, else
`none`. The iteration loop reference's First-iteration variants section says
when it is open and where each variant's review goes. Only that first
iteration has variants: set `variants` to `none` before the next iteration,
which builds one prototype from the user's answer.

## UI research findings

The gap-check lines of `prototyping-grill`, in its stage report or the session
report of a standalone invocation, name the UI research register entry that
covers each part, whether an earlier run wrote it or this run's research did.
The loop reads those entries from `.qfai/catalog/ui-research.yaml` itself, not
only through the grilling session and `grilling.md`, which keep what the
session decided but not every practice the research found.

- **Only adopted findings.** The loop passes on the `finding` of each finding
  whose `action` is `adopt`, and nothing else from the entry. A `reject` or
  `defer` finding, such as one that contradicts root `DESIGN.md` or one nobody
  verified, reaches neither role, even where it shares a source with an
  adopted one.
- **Kept corrections.** A user-correction finding of a named entry is always
  `adopt`, and is passed on like any other adopted finding.
- **Only this lineage's entries.** The session agent passes a lineage,
  `<ui-contract-id>/<screen>`, only the findings of the entries its own line
  names; a screen whose line names no entry gets none.
- **Both roles.** The generator builds to those findings, and the reviewer
  receives the same findings.

With no entry named, and in a `restyle` loop, which adds no screen, the loop
reads no register.

## Procedure

Run these for iteration `NN`: the next index after the iterations already
under `.qfai/prototype/`, or `00` when there are none.

1. **Generator** (the session agent). Reads the contracts,
   `.qfai/prototype/grilling.md`, the generator prompt, the `DESIGN.md` tokens,
   the [UI research findings](#ui-research-findings) when a gap-check line names
   a register entry, and, from the run's second iteration on, this run's latest
   reviews and the user's last answer. In a scoped run it also reads `runScope`
   in `progress.md` and `.qfai/prototype/final/index.html`, every iteration. It
   starts from the primary UI contract preflight resolved: the one the request
   names, else `prototyping.primaryUiContract`. Writes
   `.qfai/prototype/iter-NN/index.html`, holding every variant when this is the
   run's first iteration and `variants` is not `none`. Before an iteration
   built against a changed `DESIGN.md`, it runs `npx qfai catalog design`
   again. After writing a page that is not a `restyle` list, it runs
   `npx qfai validate --profile prototyping --fail-on never`; when that reports
   `QFAI-DCAT-008` on the page, it copies the `@theme` block of
   `.qfai/catalog/theme.css` into the page again and re-runs the command.
2. **Build** (the session agent). Serves `.qfai/prototype/` at the URL
   preflight checked, starting the server on the first iteration and keeping it
   running for the loop, and hands `<url>/iter-NN/` to the reviewer. In an
   iteration with variants it starts one fresh reviewer per variant and hands
   each only `<url>/iter-NN/?variant=<id>`.
3. **Reviewer** (product-surface-reviewer). Opens that URL, operates
   Playwright live and returns the payload for each UI contract and screen
   pair, and the per-iteration summary aggregated from them, per the reviewer
   prompt: the four ordinal UX axes, a critique of at most 500 words,
   `blockingFindings`, `layoutAntiPatternsDetected[]`,
   `designMdViolations[]` and `pivotDirective`. A variant's reviewer reviews
   that variant alone and never opens another. In an iteration with no
   variants the reviewer also makes the stress checks on each pair it reviews
   in full, and records what fails as the stress checks reference says.
4. **Session agent.** Writes each payload to
   `iter-NN/<ui-contract-id>/<screen>.review.json` and the summary to
   `iter-NN/review.json`. Each variant's files go under `iter-NN/variant-<id>/`.
   Each payload is checked against the closed schema
   before it is written, and one that does not conform is asked for again. A
   summary whose `layoutAntiPatternsDetected[]` is not empty scores
   `informationArchitecture` at most `acceptable`; a higher score is written as
   `acceptable`. It runs the reviewer's attempts and writes a failed pair's
   payload, as the payload schema sets out. For each `QFAI-DCAT-004` to `QFAI-DCAT-007` finding the command of step 1
   reported on `iter-NN/index.html`, it adds one `designMdViolations[]` entry to
   the summary, or to each variant's: the kind `color`, `font`, `radius` or
   `shadow`, and the value the finding names as `found`. Then it appends one
   line for the iteration to `progress.md`.
5. **The user.** Put the prototype to the user, as below.

### Putting the prototype to the user

**Resume the session against the reviewed prototype**: the reaction and
everything it raises are a new frontier, not one question — a prototype can
make several decisions answerable at once, and `.agents/rules/grilling.md` ends
a session when no node is open rather than on one answer. Its critical
decisions go to the user — the reaction is one, a question of taste the frozen
inputs leave open — through `AskUserQuestion` where it is callable and the
rule's fallback where it is not; the rest take the griller's recommendation.
Read `.qfai/assistant/skill/qfai-grilling/SKILL.md` before resuming it.

Show the user where a single prototype is, its four scores, and every blocking
finding, layout anti-pattern and `DESIGN.md` violation the review lists. The
review informs the answer; it does not replace it.

With variants, the reaction is put as one compare sheet, not through
`AskUserQuestion`: the sheet follows `.agents/rules/reply-forms.md`, in its
carrier order and reply text, and shows each variant's `?variant=<id>`
address, blocking findings, layout anti-patterns and `DESIGN.md`
violations. Neither the sheet nor the message that carries it shows a review
score: scores beside the variants would rank them before the user has looked,
and they stay in each variant's `review.json`. A reply whose `keep from` line names another variant is a
combination. A reply with no `pick:` whose `why:` turns down every variant is
a rejection. Neither the agent nor a review's scores pick a variant. The sheet
recommends only as `.agents/rules/reply-forms.md` § 1 permits.

Record the answer in `.qfai/prototype/grilling.md` under `## Session`,
**replacing any row with the same `Scope` and decision rather than adding beside
it, and removing its row from `## Escalated`** — the file is the current state
of the tree, not its history. The history is the run's deliberation record:
the question and its answer are one Interview row there, and each decision the
resumed session adopts is an Agent decisions row.

When the answer asks for a change, a different design, a combination or a
rejection, also append one `request` line to `progress.md`: the `iter-NN` it
answered and the user's words, quoted. `prototyping-handoff` reads these lines
to offer the user's corrections as rules.

How the session ends decides the route:

- **A pick, a combination or a rejection** — the answer to an iteration with
  variants — runs the next iteration as one prototype: the variant picked, the
  parts combined, or a pivot carrying the rejection. An iteration with
  variants is never confirmed as it stands, so its handoff does not run.
- **Confirmed** — the user says the prototype is done — goes to
  `prototyping-handoff`. A blocking finding the latest review still lists does
  not stop it; the final report names it.
- **A change** — the user asks for something this lineage can take — runs the
  next iteration, carrying their answer as the pivot.
- **A different design** — a direction this lineage does not implement — runs
  the next iteration as a pivot, carrying their answer.
- **Closed** — `proceed` or `done` without an answer to this question — records
  every other open decision as a labelled assumption and asks this question
  again. It is what the loop exists to answer, so a closure cannot assume it.
- **Stopped** — the user said `stop` — ends the run there and reports every
  open decision as open. A restyle at `none` with no refinement accepted ends
  the same way, as _Before a restyle edits anything_ says.

Under a no-question mode nobody can answer, so the question is written to
`## Escalated` and the run stops there. A reviewer's scores are not the user's
confirmation.

## Evaluator Inputs

- The live prototype, opened in the reviewer's own Playwright session.
- In a `restyle` iteration, each route's baseline at
  `.qfai/prototype/baseline/<ui-contract-id>/<screen>.txt`.
- Root `DESIGN.md` (read-only), `axisDefs`, `previousScore` and
  `designSystemChecklist`. `previousScore` and the prior reviews come from
  this run's own iterations; the run's first iteration has none. After an
  iteration with variants they are read as the iteration loop reference's
  First-iteration variants section says.
- The prior `review.json` files and `progress.md`.
- The layout anti-pattern registry the package ships.
- `.qfai/prototype/grilling.md` — what the prototype is for, what counts as
  better, and what is out of bounds. The four axes are fixed and say nothing
  about this prototype's purpose, so a reviewer without that file grades every
  prototype against the same generic bar.
- The adopted findings of the
  [UI research findings](#ui-research-findings) for this lineage, when its
  gap-check line names a register entry. The reviewer prompt says how they are
  graded.
- In an iteration with no variants, the stress checks reference, and with it:
  `.qfai/assistant/rule/references/base-components.yaml`; the output of
  `npx qfai catalog components --brief` when `.qfai/catalog/components.yaml`
  is committed; and the UI contract with the contracts its
  `x-qfai-depends-on` names, where the third check reads a field's length.
- A screenshot or HTML snapshot, only when one was taken. A finding names any
  mandatory input that is missing.

## Critical Constraints

- One prototype per iteration, except the variants of a run's first iteration
  while the direction is open; no best-of-history; the latest iteration is
  always the one put to the user.
- Token-only colors, fonts, radii and shadows — a value `DESIGN.md` does not
  declare lands in `designMdViolations[]`.
- No `mode / round / polish / branch / concept-fit` artifacts.

## Autopilot

The `ask-user` entry of the parent's `## Default Autopilot Policy` that only
this step reaches: whether a reviewed prototype is done.

## Gate

The step passes when the user confirmed the prototype. Every other ending
leaves the step open: the next iteration runs, or the run stops.
