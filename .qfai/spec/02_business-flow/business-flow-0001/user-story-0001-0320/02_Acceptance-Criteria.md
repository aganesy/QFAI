# Acceptance Criteria

## Criteria

```gherkin
Feature: Keep the user's prototype corrections as rules later runs read
  # AC-0001-0320-01
  Scenario: The candidates are the requests the review had not listed and that would recur
    Given a prototype run in which the user asked for changes before confirming
    When prototyping-handoff collects the candidates from the request lines the loop recorded
    Then a request is a candidate when no review of the iteration it answered listed anything for the same thing
    And a request that concerns only one screen's content or data is dropped
    And a rule that needs a token value DESIGN.md does not declare, or contradicts what it holds, is reported as a DESIGN.md change

  # AC-0001-0320-02
  Scenario: The user is asked once which candidates to keep
    Given a confirmed prototype whose handoff found one candidate or more
    When prototyping-handoff puts them to the user
    Then every candidate is in one sort with the columns keep and drop, each with its rule, where it would go and the request it came from
    And an item the reply does not place is dropped, and a reply that ends the asking drops every item
    And a handoff with no candidate asks nothing

  # AC-0001-0320-03
  Scenario: A kept rule that is not about one screen type or component becomes a Do or Don't line of DESIGN.md
    Given a kept candidate about colour, typography, spacing, shape, motion or tone, or one that holds for every screen
    When prototyping-handoff writes it
    Then root DESIGN.md gains one Do or Don't line in its Brand Philosophy body, and that heading when the body has none
    And no token, front matter or other line changes

  # AC-0001-0320-04
  Scenario: A kept screen type or component rule becomes a user-correction finding of the UI research register
    Given a kept candidate about one screen type or one component
    When prototyping-handoff writes it
    Then the register entry for that subject, or a new one, gains one adopted finding whose reason opens with "User correction:" and whose source is primary
    And the entry's other findings stay
    And an entry holding only such findings covers no gap, and a step that replaces the entry keeps them

  # AC-0001-0320-05
  Scenario: A kept register finding reaches a later prototype without a gap
    Given a register entry that holds a user-correction finding
    When a later prototype run has a screen in scope whose type or component is the entry's subject
    Then prototyping-grill names the entry for that screen, whether or not the run adds the screen or the project already covers the subject
    And the generator and the reviewer of that screen receive the finding
```
