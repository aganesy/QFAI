# Acceptance Criteria

## Criteria

```gherkin
Feature: Keep UI research in a register that later prototype runs reuse
  # AC-0001-0319-01
  Scenario: A register entry covers an added screen while its sources match the pinned versions
    Given a prototype stage whose run adds a screen type or a component the pattern references and the component catalogues do not cover
    And the UI research register holds an entry for that subject
    When prototyping-grill checks the added screens
    Then the entry covers the gap when each of its sources that records a package records a version whose breaking part matches the version the project pins
    And the run researches that subject again when any such source does not match

  # AC-0001-0319-02
  Scenario: The gap research fills the first four axes of the UI research brief
    Given a prototype stage whose gap check leaves a subject no pattern reference, catalogue or register entry covers
    When prototyping-grill researches that subject
    Then it fills the pattern, accessibility, catalogue and domain-analogues axes of the UI research brief for it, each finding with its action
    And it records the framework-idioms and locale axes as not applicable with the reason

  # AC-0001-0319-03
  Scenario: The gap research is written to the register
    Given a prototype stage whose grill researched one or more subjects
    When the research is done
    Then the register holds one entry for each researched subject, replacing an earlier entry for the same subject
    And the entry keeps every adopted, rejected and deferred finding with the sources it rests on

  # AC-0001-0319-04
  Scenario: The prototype loop builds from the adopted findings of the register
    Given a prototype stage whose gap-check lines name register entries
    When qfai-prototyping runs its loop
    Then the generator and the reviewer of each lineage receive the adopted findings of the entries its own line names
    And a rejected or deferred finding reaches neither

  # AC-0001-0319-05
  Scenario: Findings a discussion recorded reach the register or DESIGN.md
    Given a discussion whose record holds the findings its visual reference survey or UI research brief adopted, rejected or deferred
    When the specification stage runs common-design-md on the run's record, whether or not root DESIGN.md changes
    Then each colour, typography and motion survey finding is a point of DESIGN.md
    And each section-pattern, component and accessibility finding and each brief finding is written, with its action, to the register entry of its subject

  # AC-0001-0319-06
  Scenario: qfai validate warns about a register that later runs cannot rely on
    Given a project with a UI research register
    When qfai validate runs in the prototyping, saas-package, verify or full profile
    Then it warns about a register that does not have the register's shape
    And it warns about each finding that cites a source the register does not hold
    And it warns about each source that lacks its location, its date, or the version of the package it records
    And a project with no register gets none of these warnings
```
