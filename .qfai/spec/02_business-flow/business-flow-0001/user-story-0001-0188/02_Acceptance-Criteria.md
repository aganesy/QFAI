# Acceptance Criteria

## Criteria

```gherkin
Feature: Stop only for my decision or a fact only I hold
  # AC-0001-0188-05
  Scenario: Only what is unsettled is asked
    Given work blocked by one missing value
    When the session asks for it
    Then exactly one question is put and the work goes on afterwards
    And no discussion stage is added
```
