# Acceptance Criteria

## Criteria

```gherkin
Feature: Refuse a plan a session cannot use
  # AC-0001-0218-01
  Scenario: A plan names only installed steps
    Given a plan
    When the core loads it
    Then every step it names is an installed step
    And a plan that names a step the project lacks, or a step only another step starts, is refused

  # AC-0001-0218-02
  Scenario: A step is pass-through or conditional, never both
    Given a plan whose step is written as a mapping
    When the core loads it
    Then it is refused unless the mapping says exactly one of `passThrough: true` and `when`

  # AC-0001-0218-03
  Scenario: Every plan that changes files runs the verify block
    Given the shipped plans
    When they are loaded
    Then the `fix`, `change`, `upkeep` and `release` plans hold one verify stage running the three verify steps in order
    And the `decide` plan ends with `triage-close`

  # AC-0001-0218-04
  Scenario: The release point names a stage of the plan
    Given a plan that declares `releasePoint`
    When the core loads it
    Then the plan is refused unless the point is the id of one of its stages

  # AC-0001-0218-05
  Scenario: A plan holds only the keys of the format
    Given a plan with a key the format does not name, on the plan, a stage or a step
    When `plan` loads it
    Then it is refused, naming the key

  # AC-0001-0218-06
  Scenario: A review is the specification review or the code review
    Given a plan whose stage carries `review`
    When `plan` loads it
    Then `spec` or `code` is admitted
    And any other value is refused
```
