# Acceptance Criteria

## Criteria

```gherkin
Feature: Get one fixed plan for each of five work types
  # AC-0001-0220-02
  Scenario: The decide plan ends in a decision record
    Given the work type `decide`
    When its plan is returned
    Then it runs a discussion stage and a close stage, records a decision or a split and ends at `triage-close`
    And it holds no verify stage and no review

  # AC-0001-0220-04
  Scenario: The change plan goes through the specification
    Given the work type `change`
    When its plan is returned
    Then its stages are the specification, the prototype, the implementation, the change note and the gates
    And the specification review follows the specification stage and the code review the change note
    And the prototype steps are conditional on the change adding or reshaping a screen
    And a change that removes a feature deletes a test only when every example it annotates was removed
    And a change that renames a concept changes nothing but the name

  # AC-0001-0220-05
  Scenario: The fix plan diagnoses, repairs and verifies
    Given the work type `fix`
    When its plan is returned
    Then its stages are the diagnosis, the specification, the implementation, the change note, the gates and the confirmation by the reporter or an outside environment
    And a fix that changes what a story or a contract states gets the specification stage with a specification review
    And the steps a vulnerability, an unreachable environment, an intermittent failure, an outside reference, slowness and a regression need are conditional
    And the harness and soak steps of an intermittent failure still run and record an evidence applicability check
    And harness construction is unnecessary only with preexisting executed Red matching the failure signature and a verified ordinary cause with no clock, operation order, parallelism, load, timing or race dependence
    And a verified ordinary cause is demonstrated with fixed inputs and a directly constructed failing state, and the intermittent report itself is not that proof
    And repetitions are unnecessary only after diagnosis verifies that cause, with prior executed Red and a matching executed Green, the same test run with the same command as the Red, at the exact current revision and no timing or load uncertainty
    And unknown causes or controlled races require the real procedures
    And missing or mismatched Red cannot establish either exception; a Green of another test or command, stale Green or pending CI cannot establish the repetition exception
    And a report names the evidence and why stress or repetitions are unnecessary without claiming they ran or passed
    And the number of repetitions is a named positive count, or three divided by a measured positive failure rate rounded up, and without either the soak step stops `blocked` naming the missing input instead of guessing a count

  # AC-0001-0220-06
  Scenario: The upkeep plan changes tests, tooling, dependencies, structure or wording
    Given the work type `upkeep`
    When its plan is returned
    Then its stages are the edit, the change note and the gates, and every step of the edit stage is conditional
    And a merge whose conflicts must be resolved is resolved by `maintain-edit`, keeping only what one side already had
    And a quarantine is lifted only after the recorded real repetitions, whatever the evidence of an ordinary cause

  # AC-0001-0220-07
  Scenario: The release plan stops for the user's approval
    Given the work type `release`
    When its plan is returned
    Then its stages are the preparation, the gates and the release, and the release stage is its release point
    And it never publishes on its own

  # AC-0001-0220-09
  Scenario: An operation on finished work and an owned cleanup run without a plan
    Given an operation the user named on finished work that changes no tracked file, or authorized owned temporary directories to clear
    When the session carries it out
    Then it gets no plan and the session runs it directly
    And `triage-operate` and its safeguards apply when `qfai-triage` is invoked by name and in the `release` plan, and `triage-owned-cleanup` when `qfai-triage` is invoked by name, each writing only the records a triage step may write
    And owned cleanup checks authority, current ownership and every target before deletion, then verifies target absence and unchanged tracked files and index
    And denial, unsafe or changed targets, busy targets or partial deletion keep it unfinished instead of reporting cleaned
    And before a merge `triage-operate` merges the base into the branch locally, pushes and waits for the checks, never enabling the host's auto-merge, and resolves conflicts confined to the decision and question registers with the union merge
    And it merges only when the fetched base matches the recorded commit and checks and review requirements hold for the updated head, with the forge merge conditional on the reviewed head
    And an operation that needs any other tracked change reports `needs-change`, and the session picks the work type of that change

  # AC-0001-0220-10
  Scenario: The entry and the largest plan stay under a reading ceiling
    Given the `qfai-run` `SKILL.md` and the five plan documents `plan` prints
    When their sizes are measured
    Then the `SKILL.md` and the largest plan document hold together at most 10,000 characters
```
