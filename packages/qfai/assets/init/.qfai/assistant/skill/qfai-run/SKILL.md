---
name: qfai-run
title: QFAI Run (Change request entry)
description: "Use when the user asks in plain words for a change to the project's tracked files (a fix, a feature, a removal, a specification or document edit, a decision to record or a release) and names no stage skill. Picks the work type and runs the stages of its `npx qfai workflow plan --type` plan. Not for a question, an investigation or an operation that changes no tracked file."
argument-hint: "<the change, in your own words>"
allowed-tools: [Read, Glob, Grep, Write, Edit, Bash, TodoWrite, Task, Agent]
steps: []
requires: [common-policy-check, common-review-cycle]
mode: execution-focused
---

## /qfai-run - Change request entry

In a git worktree, follow the worktree's own copy of this file. Read a reference only when a line below names it.

A question, an investigation or an operation such as a push gets no plan: answer or run it directly. A request naming a stage skill goes to that skill. `stop` ends the work at once and lists every open decision. `workflow.mode` in `qfai.config.yaml`: `off` plans nothing, `shadow` states what the request asks and writes nothing, no key means `active`.

## The work

1. **Pick the work type** from the request.

   | Type      | The request                                                                               |
   | --------- | ----------------------------------------------------------------------------------------- |
   | `fix`     | Behaviour differs from what the project states or should do                               |
   | `change`  | Adds, changes, renames or removes behaviour, or makes the surfaces that state it agree    |
   | `upkeep`  | Tests, tooling, dependencies, structure or wording, with no change to specified behaviour |
   | `decide`  | A design, a scope or a proposal to settle and record                                      |
   | `release` | A release, a backport or its notes                                                        |

   Slowness, an intermittent failure and a vulnerability are `fix`. A decision to record is `decide` even when it is asked as a question.

2. **Plan.** Run `npx qfai workflow plan --type <type>` (or `node_modules/.bin/qfai`). Put no request text on the command line. If the launcher is missing, read `references/operator-screens.md`; a refused plan's `message` says what to do.
3. **Announce** the goal, the stages in plain words and the kinds of file the work may change. The announcement asks nothing. Then search once for open work on the same problem, as `references/operator-screens.md` says, and wait for the user only on a match. Then run `common-policy-check`.
4. **Run the stages** in plan order. A step's file is at the plan's `stepPath`, as are `common-policy-check` and `common-review-cycle`.
   - A step with `when` runs only where its condition holds: judge it when the step is reached, and run the step later if a later step's result makes the condition hold. A `passThrough` step always runs and may show it has nothing to write. Every other step runs. Add and reorder nothing.
   - A stage none of whose steps ran is skipped, with its review.
   - `done` says what is true when the stage is complete.
   - Do the work yourself. Start a sub-agent only as `.qfai/assistant/rule/shared-skill-delegation-baseline.md` allows.
5. **Review.** After a stage whose `review` is `spec`, `requirements-reviewer` reviews; for `code`, `implementation-reviewer`. `common-review-cycle` says who else joins and when no reviewer is needed. No agent reviews its own work. Fix or answer each finding once.
6. **Decisions.** A decision that contradicts a specification, a contract or a recorded decision, cannot be taken back, or rests on product intent nothing written states goes to the user before anything that depends on it changes. Take every other decision yourself and write it as an Agent decisions row of the run's deliberation record.
7. **Release.** Before the stage `releasePoint` names, when one of its steps will run, ask the user to approve the release. The approval authorizes no push, merge, tag or publication the step's own rules do not allow.
8. **When the work turns out to be another type**, or to need no change, say so, take the plan of the type it is, or end with the report. Work no stage of the plan does is named in the report with the skill that does it, never done.
9. **Report** as `references/operator-screens.md` `## Final report` says. An approval that was hard to reverse, surprising and a real trade-off is one `decisions.md` row; any other is stated in the report. `verify-commit` commits locally and never pushes. When the report closes the user's last task, follow `.agents/rules/session-feedback.md` once.

Never push, open a pull request, merge, deploy or spend money without the user's own instruction or a project policy naming it.

## Under a no-question mode

Nothing is asked. An open-work match is taken as continue and reported as an assumption. A critical decision or a release approval becomes one `open-questions.md` row, and the work stops before the change that depends on it.

## User Questions (AskUserQuestion Protocol)

Follow `.qfai/assistant/rule/shared-skill-operating-baseline.md#user-questions-askuserquestion-protocol`.

## References

- `references/operator-screens.md`: recovery, questions, replies to a waiting step, several targets under one goal, the final report.
- `references/reached-step-observations.md`: at a stage boundary.
- `references/evidence-delivery.md`: when evidence must be handed over before archive.
- `references/codex-cloud-install.md`: before configuring an environment's install script or preparing a fresh checkout.

## Default Autopilot Policy

- auto-decide:
  - output formatting
  - equivalent-option pick
- ask-user:
  - each critical decision, each release approval and an open-work match
- hard-required:
  - change request (the user's own words; an empty request is asked for, never guessed)

## Completion Contract (Shared)

Follow `.qfai/assistant/rule/shared-skill-operating-baseline.md#completion-contract-shared`. **Smallest applicable smoke check**: the plan's `verify-qfai-gate` and `verify-repo-gate`; a plan with neither runs no gate, and the report says so. Unavailable gates are UNRUN, never PASS.

project_memory:

- The user names no stage after the first request.
- The session picks the work type; the plan fixes the stages and their order.
