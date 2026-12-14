# Acceptance Criteria

## Criteria

```gherkin
Feature: Show a prototype at the edges its contracts and catalogue name
  # AC-0001-0321-01
  Scenario: The stress checks run on every fully reviewed screen of an iteration without variants
    Given a prototyping loop iteration that has no variants
    When the session agent hands the iteration to the reviewer
    Then the reviewer receives the stress checks, the base component catalogue, the component brief when a catalogue is committed, and the contracts the UI contract depends on
    And it makes the checks on each pair it reviews in full, after the walk of its primary tasks
    And a variant's reviewer does not receive them, and a render-check screen and a components-only scope are not checked
    And the generator is told the cases the reviewer will make and marks each catalogued part

  # AC-0001-0321-02
  Scenario: The reviewer makes each case in its own session
    Given a prototype page drawn with sample data
    When the reviewer makes a stress check
    Then it changes the loaded page or the viewport in its own Playwright session, and reloads the route before each of the five checks
    And the generator builds no switch for a case
    And in a restyle iteration no case is sent through a control that saves

  # AC-0001-0321-03
  Scenario: Each check reads its edge from the component catalogue, a contract or a published criterion
    Given a screen reviewed in full
    When the reviewer makes the five checks
    Then a marked catalogued part is brought into each state its entry lists that the screen offers a way into
    And a list or table is shown with one row and with the rows its pagination states for a page
    And a data text is shown at its declared length, the smallest where several contracts declare one, and as one unbroken string
    And the primary tasks are walked at 320 by 640 CSS pixels and at 640 by 360 CSS pixels, which is a zoom of 200%

  # AC-0001-0321-04
  Scenario: No edge is invented where no contract states one
    Given a field whose length no contract declares, or a list whose pagination states no number
    When the reviewer reaches that case
    Then the case is not made and the critique reports the field or the list as unbounded
    And the unbroken string is still tried on the field
    And a case or check the reviewer could not make is named in the critique with the reason

  # AC-0001-0321-05
  Scenario: A failure the run made is a blocking finding, and any other result is critique
    Given a stress check in which content is cut off or absent, covered beyond uncovering, or out of reach, the page scrolls sideways at 320 CSS pixels, or a part's state does not differ from its other states
    When the reviewer records it
    Then it is one line for each element and defect in the pair's blocking findings, naming the screen, the check, the element, what broke and the correction
    And in a scoped run a failure the confirmed prototype already had, and in a restyle iteration every failure, goes in the summary's critique instead
    And a component shown in more forms than it lists is critique, never a blocking finding
    And wrapping, and truncation with a way to read the value that keyboard and touch reach, are not failures
    And a prior review made without the checks is compared without the stress check lines
    And the payload schema gains no key
```
