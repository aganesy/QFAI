# Acceptance Criteria

## Criteria

```gherkin
Feature: Run every step of the plan
  # AC-0001-0209-01
  Scenario: A plan names every step with its mark
    Given a plan whose stage lists its steps in order, some pass-through and some conditional
    When `plan` returns it
    Then it names every step of the stage, in plan order, with its pass-through mark or its condition
    And the document is the same for every request

  # AC-0001-0209-07
  Scenario: A conditional step runs only where its condition holds
    Given a plan with a step that carries `when`
    When the session reaches it
    Then it judges the condition for the request and runs the step only where it holds
    And it runs the step later when a later step's result makes the condition hold
    And the final report names each conditional step that ran
    And a stage none of whose steps ran is skipped, with its review
```
