# Acceptance Criteria

## Criteria

```gherkin
Feature: Fix a typo directly
  # AC-0001-0191-01
  Scenario: A typo is fixed as upkeep
    Given a change confirmed to alter no behaviour, story, setting or contract
    When the session picks `upkeep` for it
    Then `qfai-maintain` makes the edit inside the scope and returns the diff, the no-behaviour-change judgement, an independent review and the lint and link checks
    And a full verify follows

  # AC-0001-0191-02
  Scenario: Excluded changes are never made as a wording edit
    Given a change to a dependency, a workflow file, an authorization condition, an environment setting, SQL, a generated file, a normative README command, or QFAI's own skills or rules
    When the session plans it
    Then `maintain-edit` does not make it as a wording edit
    And a semantic effect found during a wording edit stops the step before the edit
```
