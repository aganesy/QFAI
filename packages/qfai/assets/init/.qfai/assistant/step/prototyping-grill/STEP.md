---
name: prototyping-grill
owner: qfai-prototyping
purpose: "Settle by a delegated grilling session what the prototype is for, before the loop builds anything."
requires: []
---

# prototyping-grill

The first step of a prototyping run. It fixes the scope the loop covers and
settles, by talking, the questions that do not need a prototype to answer.

## Reads

- `.qfai/assistant/skill/qfai-grilling/SKILL.md` and `.agents/rules/grilling.md`.
- The specs in the story tree, the UI contracts in scope (see [Scope](#scope))
  and root `DESIGN.md`.
- `.qfai/prototype/grilling.md`, where an earlier run left one.
- `.qfai/prototype/final/index.html` and `final/handoff.json`, when the request
  scopes the run (see [Run scope](#run-scope)).
- For the screens the run adds, the pattern references, catalogues, UI research
  register and protocol
  [UI research for uncovered screens](#ui-research-for-uncovered-screens)
  names.

## Writes

- `.qfai/prototype/grilling.md`, before the first iteration of
  `prototyping-loop`.
- `.qfai/catalog/ui-research.yaml`, the UI research register, when the gap
  research ran: one entry per subject it researched.
- One Agent decisions row of the run's deliberation record for each decision
  the session adopted, and one Interview row for each question put to the user.
  The step writes the record and never reads one: no file under
  `paths.deliberationDir` is an input.
- In the stage report, the session report in a standalone invocation, the gap
  check and, when it finds a gap, the `research_summary` and the
  `ui_research_brief` of
  [UI research for uncovered screens](#ui-research-for-uncovered-screens).

## Scope

A Markdown UI contract contributes its declared responsibility to the loop. Derive screen routes and interactions in the prototype. Existing YAML contracts contribute their declared screens. One invocation
covers all of them: it does not ask which contract is primary, and reads no
spec-level marker.

Inside a plan `qfai-run` follows, the run's flow narrows that set:

- The run works only on the UI-bearing UI contracts that serve the business
  flow the request names, or the one the session settles from the request. A
  contract serves a flow when one of its rules cites an example of one of that
  flow's stories. The app frame, the UI
  contract that holds the app shell and the home, serves no flow and is read
  with every one, so the prototype renders the flow's screens inside the shell.
- It settles the one visual decision the plan needs within the existing root
  `DESIGN.md` and those contracts. It changes no UI contract that serves only
  another flow, and creates no contract.
- When no UI-bearing contract serves the bound flow, the run writes no
  `DESIGN.md`, no UI contract and no surface declaration. Stop with outcome
  `blocked`. In the session report, name the missing UI surface, the
  flow and the operator responsible for supplying the UI-bearing contract.
  Resume only when that contract serves the bound flow.

A standalone invocation still resolves every UI-bearing UI contract.

The scope floor is unchanged, and no session narrows it: its single home is
`.qfai/assistant/rule/constitution.md` Article VII § Prototyping exception
(scope floor).

### Run scope

A run can rebuild part of a prototype the user already confirmed. The record's
optional `## Run scope` section names what the run changes, one entry per
line: a screen as `<ui-contract-id>/<screen>`, or a shared component by its
repository path or by the `item` that `final/handoff.json` `procurement`
names for it. Take the entries from the request, settle them in the session,
and write them afresh each run: a `## Run scope` an earlier run left does not
carry over.

The run covers the whole product, and the session report says so, when:

- the record has no `## Run scope`, or an empty one;
- `.qfai/prototype/final/index.html` is missing, or `final/handoff.json` is
  missing or lacks `finalArtifact` or `procurement`, as the restyle short
  form does;
- the run is a `restyle` loop.

Write no `## Run scope` in any of these cases.

Check the earlier `final/` against every declared screen outside the scope: it
needs a route in `final/index.html` and a `procurement` row. Add each screen
that lacks either to the scope; when the scope would then hold every screen,
run the whole product instead.

## UI research for uncovered screens

A screen the run adds is one in scope that has no route in
`.qfai/prototype/final/index.html`. With no `final/index.html`, as before a
first prototype, it is a screen the change adds, not one the project already
ships. A `restyle` loop adds no screen and skips this section.

Check each screen the run adds against what the project already has:

- **Its type.** An application screen's type is the entry of
  `.qfai/assistant/skill/qfai-sdd/references/business-ui-patterns.md` that
  `sdd-contract` named for it, or, where its contract names none, the closest
  entry the agent judges. For a screen of `surface: marketing`, each of its
  sections takes its entry in
  `.qfai/assistant/skill/qfai-sdd/references/marketing-ui-patterns.md`
  instead. A screen or section that matches no entry is a gap.
- **Each component the screen needs.** Each element and `structure` group the
  screen's UI contract declares is checked against the component catalogue the
  `Component catalogue` row of `<paths.contractsDir>/tech.md` names and the
  components `.qfai/catalog/components.yaml` lists. One neither lists is a gap.
  A row that reads `none` or still holds its template placeholder, or a missing
  `components.yaml`, covers nothing.

Root `DESIGN.md` holds the brand and its tokens and specifies no screen type or
component, so it closes no gap; the research reads it, and a finding that
contradicts it is `reject`.

Then read the UI research register, `.qfai/catalog/ui-research.yaml`, as
`.qfai/assistant/rule/research-first-protocol.md#ui-research-register` says. A
gap whose screen type or component is the `subject` of an entry is covered by
that entry while each of its cited sources that records a `package` matches
the version the project pins in its breaking part, as the protocol's Version
Rule reads it. An entry with a source that no longer matches, or whose
package the project pins nowhere, covers nothing, and its subject stays a gap.
So does an entry that holds only user-correction findings, which the
protocol's register section defines.

With one gap or more, run `.qfai/assistant/rule/research-first-protocol.md`
before the session, scoped to UI and to the gaps alone: it researches no
screen type and no component the project or the register already covers. For
each gap, fill a `.qfai/assistant/rule/references/ui-research-brief.md` entry:
the pattern, accessibility, catalogue and domain-analogues axes each with a
finding and its sources, and the framework-idioms and locale axes as not
applicable with the brief's reason. Each `reflection` entry's `finding` names
the subject it answers, the screen type or the component as the check's line
names it, so that its finding reaches that subject's register entry. The
session reads the summary's
`best_practices` and `anti_patterns` and the brief before its first question.
With no gap, run no research.

When the research is done, write one register entry per researched subject,
replacing an earlier entry with the same `subject`: every finding of its brief
and reflection with its `action`, an applied reflection written as `adopt`, and
the sources the findings cite added to the register's `sources` as the
protocol's register section says. The new entry keeps the user-correction
findings of the one it replaces. A research finding that contradicts one of
them is `reject`.

The stage report, the session report in a standalone invocation, records the
check as one line per screen the run adds: `<ui-contract-id>/<screen>`, its
type, and the pattern entry, component or register entry that covers each part,
or the gap. A researched gap's line names the register entry the research
wrote. A run that adds no screen says so instead.

The corrections a user kept are read without a gap. For each screen in scope,
added or not, the check also names the register entry whose `subject` is the
screen's type or one of its components when that entry holds a
user-correction finding, and the report records one line for that screen even
when the run adds none. A `restyle` loop reads no register.

## What is grilled, and what is prototyped

This skill exists for the questions talking cannot settle. "How should this
feel" and "one long form or three pages" need something to react to, and no
amount of rephrasing turns them into answerable ones — talking through one is
where a session balloons, because the agent rephrases, the user guesses, and the
scope grows to fill the uncertainty.

The questions around it can be settled by talking, and are grilled before the
loop starts, through the `qfai-grilling` skill. **Read
`.qfai/assistant/skill/qfai-grilling/SKILL.md` before starting either session**
— this one and the one `prototyping-loop` resumes each time it puts a
reviewed prototype to the user. It is the
single implementation, and it carries what this step does not restate: the
preconditions a session is entered under, what it takes as input, what a
no-question mode does to it, and how it ends. A host that loads skill bodies
lazily hands the agent the name and not the procedure, and an agent with the
name alone improvises an interview that reads exactly like the method.

| Settled by talking, before the loop | Made answerable by the loop, settled by the user against it |
| ----------------------------------- | ----------------------------------------------------------- |
| What the prototype is for           | How it should feel                                          |
| What would count as better          | Which layout carries the task                               |
| What is out of bounds               | Which of two shapes reads faster                            |

Running the loop on the left column wastes iterations: the loop answers by building,
and building is the expensive way to learn something a sentence would have
settled. Grilling the right column is the error the rule master names, and it
costs a session rather than an iteration.

**The prototype makes a decision answerable; it does not take it.** Put the
result in front of the user and ask the question again against it. An agent that
builds one, judges it, and carries on has settled a question of taste on the
user's behalf — with more evidence than before, and still not the user's answer.

## Procedure

1. Resolve the scope above. With no UI-bearing contract at all, there is nothing
   to grill: go on to `prototyping-preflight`, whose deterministic no-op ends
   the run.
2. Run the gap check of
   [UI research for uncovered screens](#ui-research-for-uncovered-screens),
   and the research it calls for.
3. **Only what the inputs leave open.** The specs, the UI contracts in scope
   and `DESIGN.md` are read first, and a question they answer is not on the
   frontier: the method reads a fact rather than asking about it, and a session
   that re-opens a frozen requirement produces an answer that drifts from it.
   What is left is what the session is for.
4. Run the session. **It is delegated** (`.agents/rules/grilling.md` § Two
   kinds of session). The session agent starts the griller, never a stage
   worker. The griller interviews the session agent, which generates the
   prototype; the evaluator is not interviewed. Each decision that is not critical takes its
   recommendation. `DESIGN.md` is frozen from the discussion stage's answers, so
   a question of taste or purpose it already answers is adopted from it. One it
   leaves open is product intent, which is critical, and goes to the user.
   The method is `.agents/rules/grilling.md`, and the session's own decisions
   are classified there rather than in this skill's buckets — they are the
   session's operations, not this one's.
5. Write the record (see [The record](#the-record)).
6. Apply the gate below before `prototyping-preflight` starts.

## Autopilot

`brand intent` is `hard-required`. Root `DESIGN.md` carries it; when the
evidence does not establish it, ask for it, and under a no-question mode stop
and name it.

## The record

**The session's answers are written down, and the loop reads them.** They go to
`.qfai/prototype/grilling.md`, under `## Session` for the decisions
— an adopted one names the agent that recommended it and why it was taken —
and `## Escalated` for a critical decision the user has yet to settle, plus
`## Run scope` when the run is scoped (see [Run scope](#run-scope)). The
generator and the reviewer both take that file as an input — named in
`prototyping-loop`'s `## Evaluator Inputs` and in the generator's
contract set — because a decision the loop cannot read is one it will
contradict on the next iteration, and the user will be asked to re-settle what they
already settled.

**Every row names what it applies to**, because one invocation runs a lineage
per `UI contract × screen` and a reader that cannot tell whose answer a row is
applies all of them to each:

| Scope                       | Decision | Answer |
| --------------------------- | -------- | ------ |
| `<ui-contract-id>/<screen>` | ...      | ...    |
| `<ui-contract-id>`          | ...      | ...    |
| `global`                    | ...      | ...    |

`global` is a real answer and not a default — what the whole prototype is for is
usually one — so it is written rather than assumed from a missing key. A
generator or reviewer reads the rows matching its own lineage plus the `global`
ones, and nothing else.

**The file is written before the first iteration, empty session or not.** Where the frozen
inputs answered everything, it carries the heading and `none` under it, which
is a different statement from a file that is not there — a required input a
delegated role cannot find is an error it has to guess its way past, and
guessing is what the record exists to stop.

**It is a decision record, not a regenerable log.** A run log is reproducible by
rerunning its stage; these answers are not reproducible by re-running anything,
and every later generator and reviewer is required to read them. Keep the file
in place until the handoff. Like everything under `.qfai/prototype/`, no `qfai`
command reads it.

## Gate

**A left-column decision still under `## Escalated` stops the run before the
first iteration.**
Under a no-question mode the session cannot ask, so whichever of what the
prototype is for, what would count as better and what is out of bounds
`DESIGN.md` leaves open is recorded open, and nobody answers it. Starting the loop
there builds against nothing: the generator has
no constraint to satisfy, and the reviewer prompt says in its own words that
without the record it grades every prototype against the same generic bar.
Report the open rows and stop, the way `prototyping-loop` stops on the
confirmation it cannot ask for. The right column is not
this gate's subject — those are what the loop exists to make answerable, and
they are open by design until the user has something to react to.

Otherwise the step passes when `.qfai/prototype/grilling.md` exists
with both sections and every row carries a `Scope`, and the stage report holds
the gap check (or says the run adds no screen, as a `restyle` loop does), with
a `research_summary` and a `ui_research_brief` when it found a gap, and the
register holds an entry for each researched subject. Every `## Run scope`
entry names a declared screen, or a component (by existing path or
`procurement` item) that at least one screen in `final/index.html` renders.
Any other entry stops the run before the first iteration, naming it.
