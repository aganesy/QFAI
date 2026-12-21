# Acceptance Criteria

## Criteria

```gherkin
Feature: Get a work type's plan with one command
  # AC-0001-0222-01
  Scenario: A work type returns its plan
    Given one of the five work types
    When `npx qfai workflow plan --type <type>` runs
    Then it prints one JSON document holding the plan and exits 0
    And it creates, changes and removes no file

  # AC-0001-0222-04
  Scenario: Invalid input is refused
    Given an unknown work type, an unknown operation or flag, or `--type` missing, given twice or without a value
    When the command runs
    Then it exits 2 with one JSON document holding `ok: false` and the reasons
    And it writes nothing
```
