# Stress Checks

Passed to the product-surface-reviewer with the reviewer prompt, in every
iteration that has no variants. A prototype is drawn with sample data at one
width, so a walk of its tasks shows the screen at its best. These checks show
the same screen at the edges its contracts and its catalogue already name, and
report what breaks there as a fact.

## Contents

- When they run
- How a case is made
- The five checks
- What a failure is
- Where a result goes

## When they run

Make them on each `(UI contract, screen)` pair you review in full, after the
walk of its primary tasks, whatever `surface` the screen declares. Skip them:

- in an iteration with variants, where the user is choosing a direction;
- on a render-check screen of a scoped run. A run whose scope names components
  only has no pair reviewed in full, so it has no stress check.

The time they take counts in the pair's `wallTimeSec`. Make every check;
`softWarnings.timeBudget` reports the time and drops none. To keep it short,
try one instance of each marked part, each list and each field on a screen.

## How a case is made

You make each case yourself, in your own Playwright session, on the page as it
is served. The generator builds no switch for it.

- Replace a text, or add and remove rows, by changing the loaded page.
- A row is a `tbody tr` or a list item. For one row, remove all but the first.
  For more, repeat the rows the page has, in order, up to the count. Ignore a
  count the page prints that the case now misstates.
- Change the width through the viewport.
- Reload the route before each of the five checks, so one check's cases never
  carry into the next.
- A case lives in your session only. In a `restyle` iteration the page is the
  running app: change what it shows, and never send a case through a control
  that saves. A case the app re-renders away is one you could not make.

## The five checks

### 1. States and variants of a catalogued part

A catalogued part is an element the generator marked with `data-qfai-part`,
whose value is a component the output of `npx qfai catalog components --brief`
lists or an `id` of the base component catalogue. A `restyle` iteration's
running app carries no mark, so this check is not made there.

- Bring one instance of each marked part into each state its entry lists that
  the screen offers a way into: an invalid field by entering a value its
  validation rejects, a disabled action by leaving its condition unmet. A
  state the screen offers no way into is not checked.
- The states here are a part's own, such as invalid, disabled or current. The
  screen's empty, loading, error and success states stay with
  `lap-007-state-not-represented` and are not recorded again.
- Each state you reach differs visibly from the entry's other states, and a
  base catalogue part renders as its entry's `states` says.
- A listed component's `variants` are the values the product has. Where the
  screen shows more distinct forms of a marked component than its listed
  values give, report the component: building it means a new variant.

### 2. Row counts

For each element the UI contract declares as `type: list` or `type: table`
with a `list` other than `none`:

- one row;
- as many rows as its `pagination` states for a page.

No rows is the screen's `empty` state, which the reviewer prompt covers. Where
`pagination` is `none` or states no number, the second case is not made:
report that the element states no row count.

### 3. Text length

A data text is a cell or an item of such a list or table, or the value of a
field: what the product would fill in, not a label, a heading or a button's
wording. Its declared length is the one the element's `validations` state in
the UI contract, or else the `maxLength` or column length a contract that the
UI contract's `x-qfai-depends-on` names declares for the field. Where several
declare one, take the smallest. For each data text:

- a value of its declared length;
- one unbroken string, with no space, wider than the element that holds it,
  cut to the declared length when there is one. Where that length is too short
  to be wider than the element, this case is not made.

Where nothing declares a length, or you cannot tell which field a text shows,
the first case is not made and no length is invented for it: report the field
as one no contract bounds. The unbroken string is still tried.

### 4. A width of 320 CSS pixels

Set the viewport to 320 by 640 CSS pixels (WCAG 2.2 success criterion 1.4.10,
Reflow) and walk the primary tasks once.

### 5. A zoom of 200%

Set the viewport to 640 by 360 CSS pixels, which lays out as a 1280 by 720
window zoomed to 200% (WCAG 2.2 success criterion 1.4.4, Resize Text), and
walk the primary tasks once.

## What a failure is

A case fails when, in it:

- content the screen shows at its default width is cut off or absent, and
  nothing on the screen reaches it;
- one text or control covers another so that it cannot be read or operated,
  and neither scrolling nor closing the covering part uncovers it;
- a control a primary task needs cannot be reached or operated;
- at 320 CSS pixels wide, the page scrolls sideways. A table, and content that
  needs two dimensions such as a map or a diagram, may scroll inside its own
  container. Where root `DESIGN.md` sets `table_narrow: stack`, a table that
  scrolls instead of stacking fails, on that file's authority;
- a part's state does not differ from the entry's other states, or a base
  catalogue part does not render as its entry says.

Wrapping is not a failure. Nor is truncation with a way to read the whole
value that a keyboard and a touch screen reach, such as a link to its detail
or an expand control; a `title` attribute alone is not such a way.

## Where a result goes

- A failure is one line in the pair's `blockingFindings` for each element and
  defect, not for each case: the screen, `stress check` and its number, the
  element, what broke and the correction. It counts like any other blocking
  finding.
- A failure blocks only where the run made the gap, as the reviewer prompt's
  section on what blocks says. In a scoped run, make a failing case again on
  the same route under `<url>/final/`: where it fails there too, it goes in
  the summary's `proseCritique` instead. In a `restyle` iteration every
  failure goes there, since nothing records how the app stood these checks
  before the restyle.
- When a prior review the `pivotDirective` rule compares was made without
  these checks, as a variant's is, count `open(latest)` without the stress
  check lines. Otherwise the checks alone would read as lost progress.
- These go in the summary's `proseCritique` and never block: a field no
  contract bounds, a list that states no row count, a component shown in more
  forms than it lists, and a case or check you could not make, with the reason.
- In `proseCritique`, write one sentence for each kind of result, naming at
  most three screens, fields or parts and the number of the rest.

The payload schema is unchanged: a stress check adds no key.
