# Acceptance Criteria

## Criteria

```gherkin
Feature: Derive the design tokens and the theme from DESIGN.md
  # AC-0001-0312-01
  Scenario: The command writes the token file and the theme from DESIGN.md
    Given a root `DESIGN.md` whose front matter parses
    When `qfai catalog design` runs
    Then it writes `.qfai/catalog/design.tokens.json` in the Design Tokens Community Group 2025.10 format, holding each colour, the semantic surface, text, border, primary and status aliases, the font families, sizes and weights, and the spacing, radius and shadow tokens
    And it writes `.qfai/catalog/theme.css`, one Tailwind 4 `@theme` block with a custom property for each of those tokens
    And two runs over the same `DESIGN.md` write the same bytes, and the command prints one summary line and exits 0

  # AC-0001-0312-02
  Scenario: Layout and data display values reach the token file when DESIGN.md states them
    Given a root `DESIGN.md` with the optional `visual.layout` and `data_display` sections
    When `qfai catalog design` runs
    Then the breakpoints, content widths and minimum target of `visual.layout` become dimension tokens and theme properties, `table_narrow` stays out of both, and the data display formats ride as text on their token group
    And a `visual.layout` or `data_display` key or value outside the schema, or any value the theme writes holding `;`, `{` or `}`, fails the parse of `DESIGN.md`, and the theme is never written with such a value, even from a design that did not come through the parse

  # AC-0001-0312-03
  Scenario: The check mode compares and writes nothing
    Given a project with a root `DESIGN.md`
    When `qfai catalog design --check` runs
    Then it exits 0 when both committed files are the files the command would write, the theme with its line ends aside and the token file read as the JSON it holds, so its formatting and key order aside
    And it exits 1 with one line for each file that is missing or differs, naming it, and leaves the files as they were

  # AC-0001-0312-04
  Scenario: No DESIGN.md, or one that does not parse, writes nothing
    Given a project whose root `DESIGN.md` is absent or does not parse
    When `qfai catalog design` runs, with or without `--check`
    Then it exits 1 with one line saying so, a YAML syntax error included, and writes neither file

  # AC-0001-0312-05
  Scenario: A token file or theme out of date with DESIGN.md is a warning, and no design catalogue asks nothing
    Given a project with a root `DESIGN.md`
    When `qfai validate` runs in the `prototyping`, `saas-package`, `verify` or `full` profile
    Then a token file that is missing beside a theme, or differs from what the command would write, read as the JSON it holds whatever its formatting or key order, raises one `QFAI-DCAT-001` at warning naming the file and the command, and the theme likewise raises `QFAI-DCAT-002`
    And a project with neither file raises no `QFAI-DCAT-001` to `QFAI-DCAT-003` finding, and the other profiles raise none

  # AC-0001-0312-06
  Scenario: A hex colour in UI source that matches no token is a warning
    Given a committed design catalogue and selected `uiux.surfacePaths` files
    When `qfai validate` runs in one of those profiles
    Then each hex colour literal in those files that matches no colour of `DESIGN.md` raises `QFAI-DCAT-003` at warning at its line, naming the literal
    And a hex equal to a token colour, in any case or short form, and an in-page anchor such as `href="#add"`, raise none

  # AC-0001-0312-07
  Scenario: The implementer uses the theme instead of copying values
    Given a project initialised by `qfai init`
    When an agent reads the shipped implementation UI guidance and the DESIGN.md specification
    Then the UI guidance names both files, says to import the theme and use its variables instead of copying a value, and names `qfai catalog design` and the three warnings
    And the DESIGN.md specification says what the command writes from `visual.layout` and lists the `data_display` section

  # AC-0001-0312-08
  Scenario: The design catalogue is written only inside the project, by the run that owns it
    Given a project with a root `DESIGN.md` whose front matter parses
    When `qfai catalog design` runs
    Then a `.qfai/catalog` that is a symbolic link stops it with exit 1 and one line naming the link, and the directory it points to is as it was
    And it stages each file in a new file of its own, so a staging or moved-aside file of another run is never overwritten or removed
    And when a step fails it undoes only what it did, says in one line whether both files are as they were, and keeps a moved-aside file it could not rename back
    And it places and undoes its files only while it holds `.qfai/tools/state/design-catalog.lock`, so a run that finds the lock held writes nothing, exits 1 with one line saying whether another run is writing or the lock is to be removed by hand, and the two files always come from one run, and a lock that no longer holds its record at the end is left in place and named in its one line

  # AC-0001-0312-09
  Scenario: A value a prototype page writes that DESIGN.md does not state is a warning
    Given a root `DESIGN.md` whose front matter parses and a current prototype page
    When `qfai validate` runs in the `prototyping`, `saas-package`, `verify` or `full` profile
    Then each distinct colour value the page writes, as written, that matches no colour of `DESIGN.md` raises `QFAI-DCAT-004` at warning, whether it is written as hex, `rgb()`, `hsl()`, a colour name, a Tailwind arbitrary value or a Tailwind palette utility
    And a font family, a radius and a shadow that `DESIGN.md` does not state raise `QFAI-DCAT-005`, `QFAI-DCAT-006` and `QFAI-DCAT-007` the same way
    And a value equal to a token, a keyword such as `inherit`, `transparent` or `none`, a `var()` reference and a font weight written as `font-[600]` raise none, and the four findings need no committed design catalogue
    And only `.qfai/prototype/final/index.html` and the latest `iter-NN/index.html` are read, so an earlier iteration and a `uiux.surfacePaths` file raise none of the four

  # AC-0001-0312-10
  Scenario: A token utility counts only under the generated theme
    Given a current prototype page that names tokens through Tailwind utilities
    When `qfai validate` runs in one of those profiles
    Then a radius, shadow or font family utility that names a `DESIGN.md` key, such as `rounded-md` or `font-sans`, raises nothing when the page holds the `@theme` block `qfai catalog design` writes for the current `DESIGN.md`
    And the same utility raises `QFAI-DCAT-006`, `QFAI-DCAT-007` or `QFAI-DCAT-005` on a page that holds no `@theme` block
    And a page whose `@theme` block differs from that block, or that sets one of its properties outside it, raises one `QFAI-DCAT-008` naming `qfai catalog design`, and its token utilities raise nothing further

  # AC-0001-0312-11
  Scenario: A prototype is built on the generated theme and checked by the command
    Given a project initialised by `qfai init`
    When an agent reads the shipped prototyping steps and prompts
    Then the preflight step runs `qfai catalog design`, and the page head of the generator prompt loads the Tailwind 4 browser build and takes the `@theme` block of `.qfai/catalog/theme.css` in place of values copied from `DESIGN.md`
    And the loop step runs `qfai validate` on each iteration, records its `QFAI-DCAT-004` to `QFAI-DCAT-007` findings in `designMdViolations[]` and replaces a block `QFAI-DCAT-008` names
    And the reviewer prompt leaves the colours, fonts, radii and shadows of a prototype page to the command, and keeps them for a `restyle` iteration, whose styling is in the running app
```
