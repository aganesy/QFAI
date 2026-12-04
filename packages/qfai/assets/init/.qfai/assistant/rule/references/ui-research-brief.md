# UI Research Brief

Read when research covers a UI with a screen type or a component the project
does not have yet: a list, a detail, a form, a settings screen, a dashboard, a
date picker, a data table and the like.

The visual reference survey answers which visual direction to take. This brief
answers what a screen type or component contains: its parts, its states, its
behaviour and what a user of it expects. Research that skips the brief drifts to
inspiration sites and reports visual moods, while the screens it serves still
lack their parts.

The brief extends `.qfai/assistant/rule/research-first-protocol.md`. Every
source an entry rests on is one of the summary's `sources`, and every rule of
that protocol still applies.

## Axes

Fill one entry per axis for each new screen type or component.

1. **Pattern.** How two or three maintained design systems specify it: its
   anatomy, its states and its behaviour. A product screenshot is not a source
   for this axis.
2. **Accessibility.** The WAI-ARIA Authoring Practices pattern for each
   interactive widget it holds, and the WCAG 2.2 success criteria it touches.
3. **Catalogue.** Whether the adopted component catalogue has the block or
   component, under its exact name and version.
4. **Domain analogues.** One or two products in the same business domain, read
   for which information their users expect to find. Never a visual direction:
   the brand departs from them, it does not copy them.
5. **Framework idioms.** How the project's framework, at its installed version,
   expects this UI to be built.
6. **Locale.** The input, formatting and typography conventions of the
   project's language.

Axis 3 is not applicable when the `Component catalogue` row of `tech.md` names
no catalogue. Axes 5 and 6 are recorded as not applicable, with the reason,
until QFAI ships guidance for framework idioms and for locale to check them
against; a project that keeps its own such guidance fills them from it.

## Record

```yaml
ui_research_brief:
  - subject: string # the screen type or component, such as "list" or "date picker"
    axes:
      - axis: pattern | accessibility | catalogue | domain-analogues | framework-idioms | locale
        finding: string # what it contains, in the analyst's own words
        source_ids: [string] # the summary's sources it rests on
        not_applicable: string # instead of finding and source_ids: why the axis does not apply
        action: adopt | reject | defer # what the screen does with the finding
        reason: string # what was checked against the repository
```

- Each subject has one entry for each of the six axes: a finding with its
  sources, or `not_applicable` with its reason. An axis left out is a gap the
  research has not closed.
- A finding is checked against the repository before it is applied, as the
  protocol's rule for an external source says: its `action` and `reason` say
  what was read. A finding nothing was checked against is `defer`.
- The brief is reported with the research summary and stored where the summary
  is stored. What outlives the run is the subject's entry in the UI research
  register, `.qfai/catalog/ui-research.yaml`, which keeps each finding with its
  `action` and sources, as `.qfai/assistant/rule/research-first-protocol.md`
  describes. A UI contract gains no part for a finding: it states requirements,
  and the prototype composes the screen.
- In a discussion, the findings are put to the user with the rest of the
  research, and the answer is one Interview row of the run's record. Its
  Background lists each finding with the subject it describes, its action, its
  reason and the source IDs it rests on, and each of those sources with its
  `id`, `title`, `url` and `published`, or `locator` and `observed`, and its
  `package` and `version` where it has them, so the register entries can be
  written from the record alone. The specification stage writes the entries from
  that row. In `prototyping-grill`, the gap research fills axes 1 to 4 and
  writes the entries itself.
