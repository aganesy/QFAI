# Acceptance Criteria

## Criteria

```gherkin
Feature: Pick the work type again when a step shows the work is of another kind
  # AC-0001-0215-01
  Scenario: A diagnosis reports one verdict from a closed set
    Given a diagnose stage
    When `implement-diagnose` returns
    Then it reports exactly one verdict of the eleven
    And asked only to inspect, it changes no tracked file

  # AC-0001-0215-02
  Scenario: A result that shows another kind of work moves the session to that type's plan
    Given a session in a plan
    When a step's result shows the request is another type of work
    Then the session picks the work type again, takes that type's plan and says so in its report
    And a result that shows there is nothing to change ends the run with the report
    And the session asks nothing about the move
```
