# Acceptance Criteria

## Criteria

```gherkin
Feature: Close, answer or hand back a request without a change
  # AC-0001-0214-01
  Scenario: A run that ends at triage-close leaves only its allowed records
    Given a run that ends at `triage-close`
    When it ends
    Then no verify stage and no review have run
    And no tracked file changed except the run's deliberation record, the `open-questions.md` rows the run wrote and a required approval row that `qfai-run` wrote in `decisions.md` before the triage step
    And no triage step changed a tracked file other than that record and those rows
    And `triage-close` committed locally only that record and those rows, and pushed nothing
    And no handed-off operation ran on the user's behalf
    And the final report states the closure outcome and never that a change is done

  # AC-0001-0214-02
  Scenario: triage-close records the outcome and the follow-ups
    Given a run that found work it does not do
    When `triage-close` returns
    Then its result records the outcome and each follow-up request
    And no step is added to the plan and no follow-up is planned inside it

  # AC-0001-0214-04
  Scenario: qfai-triage is a stage skill that owns the triage steps
    Given the skills `qfai init` installs
    When `qfai-triage` is read or invoked by name
    Then it lists the nine triage steps, including bounded `triage-owned-cleanup` and `triage-operate`, and is covered by the stage-skill rules
    And invoked by name it changes no tracked file and ends at its stage

  # AC-0001-0214-05
  Scenario: Release notes are drafted and the release waits for approval
    Given a `release` plan whose request asks for release notes
    When `verify-release-notes` has written the draft and the gates have passed
    Then the user is asked to approve the release before the `release` stage
    And nothing is tagged or published

  # AC-0001-0214-06
  Scenario: A split request records its children as follow-ups
    Given a request that `triage-decompose` splits
    When the run closes
    Then each child is a follow-up request with its dependencies, and none is planned inside the run

  # AC-0001-0214-08
  Scenario: Proposal acceptance closes the request or leads to implementation
    Given a `decide` run whose `discussion-interview` recorded a proposal outcome
    When `triage-close` reads that record
    Then it records `accepted` when acceptance settles the request at triage, with no implementation to start in this project
    And it reports `adopted` only when the record shows explicit user approval to implement in this project or an implementation decision under recorded delegation that covers it, and the session then picks the work type of the implementation
    And it records `deferred` with a reason when the implementation proposal remains an assumption or open pending authorization
```
