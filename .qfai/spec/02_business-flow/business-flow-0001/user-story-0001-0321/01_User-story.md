# US-0001-0321: Show a prototype at the edges its contracts and catalogue name

## User Story

As a user who confirms a prototype drawn with sample data at one width, I want its review to show each screen at the edges its contracts and its component catalogue already name and to report what breaks there, so that I do not confirm a screen that fails with real data, on a narrow screen or zoomed in.

## Non-goals

- Having the generator build a switch for each case: the reviewer makes every case in its own session
- Inventing a length or a row count where no contract states one
- Making the checks on a variant, where the user is choosing a direction, on a render-check screen, or in a run scoped to components only
- A new key in the review payload or the summary
- Blocking on a failure the run did not make: one a scoped run's confirmed prototype already had, or any in a `restyle` iteration
- Checking the states of a catalogued part in a `restyle` iteration, whose running app carries no part mark
