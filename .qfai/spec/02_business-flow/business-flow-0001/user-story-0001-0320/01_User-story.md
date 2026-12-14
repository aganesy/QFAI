# US-0001-0320: Keep the user's prototype corrections as rules later runs read

## User Story

As a user who corrects a prototype in ways its review had not found, I want the handoff to offer those corrections as rules and write the ones I keep where later runs read them, so that I do not give the same correction twice.

## Non-goals

- Scoring or ranking the corrections, or keeping any the user did not choose
- Changing a token value of root `DESIGN.md`, which stays a specification-stage repair
- A new file for the rules: they go to root `DESIGN.md` and the UI research register
- Reading the register in a `restyle` loop, which reads none; a kept `DESIGN.md` line reaches it
- Reading the kept rules in the implement stage, which receives them through the prototype and its handoff
