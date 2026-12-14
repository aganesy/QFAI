---
name: prototyping-handoff
owner: qfai-prototyping
purpose: "Publish the prototype the user confirmed, record the handoff for implementation and keep the corrections the user chooses as rules."
requires: []
---

# prototyping-handoff

Runs only after the user confirmed the prototype in `prototyping-loop`.

## Reads

- The confirmed iteration `.qfai/prototype/iter-<final>/index.html`.
- Its latest `review.json`, for any blocking finding still open.
- `.qfai/assistant/skill/qfai-prototyping/references/handoff.md` — the handoff
  fields.
- `.qfai/prototype/grilling.md`, for the completion report.
- `.qfai/prototype/progress.md`, for `iterationKind` and any `runScope`.
- In a scoped run, the `final/index.html` and `final/handoff.json` an earlier
  run confirmed, which the merge keeps outside the scope.
- The `request` lines of `progress.md` and every `review.json` of the
  iteration each one answered, for § Keeping the user's corrections.

## Writes

- `.qfai/prototype/final/index.html` — a copy, not a symlink, of the confirmed
  iteration, or in a scoped run its in-scope parts merged in, except in a
  `restyle` loop.
- `.qfai/prototype/final/handoff.json`, a CLI-HANDOFF record.
- Root `DESIGN.md` — one **Do** or **Don't** line for each rule the user kept
  that is not about one screen type or component, and no other change.
- `.qfai/catalog/ui-research.yaml` — one finding for each screen type or
  component rule the user kept.

## Procedure

1. Copy the confirmed iteration to `.qfai/prototype/final/index.html`.
   In a `restyle` loop, copy nothing: the iteration is the live app. In a
   scoped run, replace only the in-scope parts and keep the rest, as the
   handoff reference's Scoped handoff says.
2. Write `.qfai/prototype/final/handoff.json` per the handoff reference.
3. Keep the user's corrections, as the section below says.
4. Write the completion report.

## Keeping the user's corrections

A change the user asked for that the review had not listed is one the review
could not see. Kept as a rule, it reaches the next run without the user saying
it again. This section runs in every loop, a `restyle` and a scoped run
included.

1. **Collect the candidates.** Take each `request` line of `progress.md`,
   which `prototyping-loop` wrote when the user asked for a change, a
   different design, a combination or a rejection. A request is a candidate
   when no review of the iteration it answered, each variant's included,
   listed a blocking finding, layout anti-pattern or `DESIGN.md` violation
   for the same thing.
2. **Keep only what would recur.** Ask of each candidate: would a new agent
   building a different screen make the same mistake? Drop a candidate that
   concerns only this screen's content or data, and one root `DESIGN.md`
   already states.
3. **Word each as one rule and name where it goes.** One sentence with its
   reason, worded as the rule to follow, which an agent can follow without
   this run's context.
   - A rule about one screen type or one component: a finding of the UI
     research register entry whose `subject` is that screen type or
     component, named as the pattern reference or the component catalogue
     names it.
   - Every other rule, such as one about colour, typography, spacing, shape,
     motion or tone, or one that holds for every screen: a **Do** line, or a
     **Don't** line for what the user turned down, in the `# Brand Philosophy`
     body of root `DESIGN.md`.

   A rule that needs a token value `DESIGN.md` does not declare, or that
   contradicts a line or token it holds, is no candidate: the completion
   report names it as a `DESIGN.md` change.

4. **Ask once.** Put every candidate as one sort, as
   `.agents/rules/reply-forms.md` says, with the columns `keep` and `drop`.
   Each item shows the rule as it would be written, where it would go, and the
   request it came from. An item the reply does not place is dropped, and a
   reply that ends the asking drops every item; the handoff already written
   stands. With no candidate, ask nothing.
5. **Write what the user kept, and nothing else.**
   - `DESIGN.md`: add the line under the `## Do` or `## Don't` heading of
     the body, adding the heading when the body has none. Change no token, no
     front matter and no other line.
   - The register: add the finding to the entry with that `subject`, keeping
     the entry's other findings, or write a new entry when there is none, as
     `.qfai/assistant/rule/research-first-protocol.md#ui-research-register`
     says for a user-correction finding. Its `action` is `adopt`, and its
     `reason` opens with `User correction:` and gives the request. Its
     source is `primary`: `title` is `User correction to a prototype`,
     `locator` names the screen the user corrected as
     `<ui-contract-id>/<screen>`, or the live route in a `restyle` loop, and
     `observed` is the day of the reply, as `YYYY-MM-DD`.

This is the one place a prototyping run writes root `DESIGN.md`, and it runs
only after the user confirmed the prototype.

## Autopilot

The `ask-user` entry of the parent's `## Default Autopilot Policy` that only
this step reaches: which of the user's corrections to keep as rules.

## Gate

The step passes when both files exist,
or, in a `restyle` loop, when `handoff.json` exists. Only `npx qfai validate --profile
saas-package` checks the handoff record; nothing certifies the prototype.

The completion report names:

- every blocking finding, layout anti-pattern and `DESIGN.md` violation the
  latest review still lists;
- each rule § Keeping the user's corrections wrote, with its file, each
  request it reported as a `DESIGN.md` change, or that there was no candidate;
- in a scoped run, the scope the user confirmed.

It lists no decision a session adopted: each is an Agent decisions row of the
run's deliberation record.

The completion report does not wait for an answer.
