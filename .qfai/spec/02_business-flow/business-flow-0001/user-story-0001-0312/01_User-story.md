# US-0001-0312: Derive the design tokens and the theme from DESIGN.md

## User Story

As an adopter whose brand lives in root `DESIGN.md`, I want `qfai catalog design` to write the tokens as a Design Tokens Community Group file and as the Tailwind 4 theme, and `qfai validate` to warn when either drifts from `DESIGN.md`, when UI source holds a hex colour no token states, or when a current prototype page writes a colour, font family, radius or shadow `DESIGN.md` does not state, and the shipped prototype head to use the generated theme, so that a colour changed in `DESIGN.md` reaches the prototype and the app through one command and neither copies values by hand.
