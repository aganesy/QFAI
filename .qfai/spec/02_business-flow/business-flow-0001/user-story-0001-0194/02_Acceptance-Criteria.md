# Acceptance Criteria

## Criteria

```gherkin
Feature: Claim a host as supported only with evidence
  # AC-0001-0194-03
  Scenario: A host is claimed as supported only with its evidence
    Given the tree `qfai init` writes for a host
    When the host's adapter test runs
    Then the host resolves `qfai-run` and every stage skill a plan's steps belong to
    And a host whose adapter test fails is not claimed as supported

  # AC-0001-0194-04
  Scenario: The README puts the free-text entry first
    Given the root README and the published README
    When an adopter reads them
    Then the free-text entry is the primary usage and direct stage invocation the expert path
    And neither the operating-model diagram nor the quick start has the operator typing each stage

  # AC-0001-0194-05
  Scenario: What ships keeps the repository's shipping rules
    Given the assets, schemas and plans the workflow adds
    When they are built, packed and written
    Then their size, version, launcher and language rules hold
    And the shipped schema describes the document `plan` returns
```
