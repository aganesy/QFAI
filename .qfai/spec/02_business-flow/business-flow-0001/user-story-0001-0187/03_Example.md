# Examples

## Examples

| EX-ID           | AC-Ref          | Input                                                                                                                           | Expected                                                                                             |
| --------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| EX-0001-0187-01 | AC-0001-0187-01 | A diagnose result with verdict `defective-test` whose first matched ID is a criterion, for an acceptance test with a flaky wait | The session picks `upkeep`, whose `implement-test-fix` repairs the acceptance test; then verify runs |
| EX-0001-0187-06 | AC-0001-0187-01 | A diagnose result with verdict `defective-test` whose first matched ID is an example, the defective test a unit test            | The session picks `upkeep`; `implement-test-fix` repairs the unit test; then verify runs             |
