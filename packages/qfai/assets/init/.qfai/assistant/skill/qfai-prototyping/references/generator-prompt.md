# Generator Iteration Prompt

Read by the session agent, which generates, at the start of each iteration.
Brand identity is locked by root `DESIGN.md`. Iterate on **information
architecture**, **navigation flow**, and **usability** — not visual
identity.

## Contents

- Read order
- HTML envelope (every iteration)
- Hard constraints
- Output layout
- The first iteration (seed)
- Later iterations
- Pivot guidance (what changes vs what does not)

## Read order

1. Root `DESIGN.md` (front-matter tokens + `# Brand Philosophy` body).
2. The relevant business flows, user stories, and acceptance criteria in the story tree.
3. `<contractsDir>/ui/**/*.{yaml,yml}`.
4. `.qfai/prototype/grilling.md` — what this prototype is for, what
   would count as better, and what is out of bounds. Every iteration, not only the
   first: the contracts say what the screens are, and this says which of the
   shapes satisfying them the user asked for.
   **Read the rows whose `Scope` is this lineage — `<ui-contract-id>/<screen>` or
   `<ui-contract-id>` — plus the `global` ones, and no others.** One invocation runs a
   lineage per UI contract and screen, so an unfiltered read lets another screen's
   answer constrain this one.
   **`## Session` rows are constraints; `## Escalated` rows are not.** An
   escalated row is a question nobody has answered yet. Build something that
   makes it answerable and leave it open — treating it as a settled constraint
   decides on the user's behalf the one kind of question this loop exists to
   return to them.
5. From the run's second iteration on: the user's last answer in this run,
   `iter-(NN-1)/review.json` (critique, scores,
   `layoutAntiPatternsDetected`, `designMdViolations`,
   `pivotDirective`), `iter-(NN-2)/review.json` when present, and
   `progress.md`. Where one of them is an iteration with variants, read
   the review of the variant the user picked in its place, and none after a
   combination or a rejection. A review or confirmation from an earlier run is not one of
   them: the run's first iteration is the first after `progress.md` records
   its `runScope`, present or absent.
6. In a scoped run, every iteration: `runScope` in `progress.md` and
   `.qfai/prototype/final/index.html`.
7. UI research, only when the session agent passes it: the adopted findings of
   the UI research register entries for this lineage's screen type or
   components, which the project had no pattern for. Build those parts to the
   findings, within the `DESIGN.md` tokens. A `## Session` row wins where the
   two disagree.
8. The browser-support target: the `## Technical Constraints` row of
   `01_policy/constraint.md` that names it, or Baseline Widely available where
   none does. Read it before choosing a platform feature. A feature newer than
   the target goes in only with a fallback that keeps the screen working where
   the feature is missing, as
   `.qfai/assistant/rule/ui-procurement.md#platform-features-and-the-browser-support-target`
   says. Consult the catalogue during feature selection. Only a feature beyond the browser-support target needs a selection record. Record why it is needed and its fallback in the region’s procurement record, then carry the exception into the handoff.
9. When `.qfai/catalog/components.yaml` is committed, the output of
   `npx qfai catalog components --brief`, which the session agent includes in
   each screen unit's brief: one line per listed component and the design
   token count. Build a region from the component listed for its pattern. A
   part no line lists but `.qfai/assistant/rule/references/base-components.yaml`
   describes, such as an error summary or a skip link, is built to its entry
   there.

## HTML envelope (every iteration)

Every `iter-NN/index.html` starts with the head below. Copy the
`@theme { … }` block of `.qfai/catalog/theme.css` into the
`text/tailwindcss` style element exactly as the file writes it, and write no
other `@theme` block. `prototyping-preflight` wrote that file from root
`DESIGN.md` with `npx qfai catalog design`: never copy a value from
`DESIGN.md` by hand. A `restyle` iteration writes no head, since its page
only lists live routes.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
    <script src="https://unpkg.com/lucide@latest"></script>
    <style type="text/tailwindcss">
      @theme {
        /* every line of the @theme block of .qfai/catalog/theme.css */
      }
    </style>
  </head>
</html>
```

Body markup uses the utilities the theme's properties name: `--color-primary`
gives `bg-primary`, `text-primary` and `border-primary`, `--radius-md` gives
`rounded-md`, `--shadow-lg` gives `shadow-lg`, `--font-display` gives
`font-display` and `--text-lg` gives `text-lg`.

## Hard constraints

`npx qfai validate` reads the page: the rule bodies of `<style>` elements,
`style="..."` attributes, `class="..."` attributes and `@apply`. It warns
about each colour, font family, radius and shadow root `DESIGN.md` does not
state (`QFAI-DCAT-004` to `QFAI-DCAT-007`), and about a `@theme` block that
is not the generated one (`QFAI-DCAT-008`). The session agent runs it on
every iteration and records each value in `designMdViolations[]`. The user
sees every entry before confirming the prototype.

Within a run the only way past a finding is to change the HTML: use a
token already declared in `DESIGN.md`, or drop the value. Do **not**
edit `DESIGN.md` to widen the allowlist mid-loop. A genuine brand change
is a separate decision: the user edits `DESIGN.md`, and the next iteration
is built against it.

### What the command reports

- **Colour.** A `#hex`, an `rgb()`, `hsl()` or other colour function, a
  CSS colour name on a colour property, and an arbitrary value such as
  `bg-[#ff0000]`, when it matches no colour of `DESIGN.md`. Every Tailwind
  palette utility is reported too (`bg-blue-500`, `text-white`,
  `bg-black/50`): Tailwind 4 still ships its palette, and no token backs
  it. Write `text-surface`, not `text-white`.
- **Font family.** A `font-family` whose first family starts none of
  `family_sans`, `family_display` and `family_mono`, an arbitrary
  `font-[Georgia]`, and `font-serif`. `font-[600]` and `font-bold` are
  weights and pass.
- **Radius.** A `border-radius` value that is no `visual.radius` value,
  compared as written (`12px` is not `0.75rem`), an arbitrary
  `rounded-[13px]`, bare `rounded`, and a size with no `visual.radius` key
  such as `rounded-xl`. `rounded-sm`, `-md`, `-lg` and `-full` pass, side
  and corner forms included.
- **Shadow.** A `box-shadow` value that is no `visual.shadow` value, an
  arbitrary `shadow-[…]`, bare `shadow`, a size with no `visual.shadow` key
  such as `shadow-xl` or `shadow-inner`, and every `drop-shadow` size,
  since the theme writes none. `shadow-sm`, `-md` and `-lg` pass.
- **Theme block.** A `@theme` block that differs from the generated one,
  and a theme property set again outside the block.
  Run `npx qfai catalog design` and copy the block again.

A utility that names a token, such as `rounded-md`, `shadow-sm` or
`font-sans`, is reported on a page with no `@theme` block: there it takes
Tailwind's own value. Each distinct value is reported once, however often
the page writes it, so fixing the value once clears the finding.

### Contrast floor

Text must meet `DESIGN.md.accessibility.contrast_ratio_min` against the
background it sits on, or WCAG AA where the pack declares no floor.

The reviewer reads a pair from the element that states both a text colour
and a background, such as `text-text` on `bg-surface`. An element that sets
a text colour without a background is judged against nothing, which is not
permission: the colour it inherits still has to carry the ratio, and the
reviewer walks it.

- Pair every foreground with the background it is actually drawn on,
  on the same element, so the ratio is checkable.
- Pick both from `DESIGN.md.visual.colors`. A pair of tokens that fails
  the declared floor is a defect in the palette, not a licence to write
  a literal.
- A pair the reviewer cannot read is not judged: a named colour, `hsl()`,
  the space-separated `rgb(r g b)` form, a value carrying alpha, or a
  shorthand with more than a colour in it. Prefer `#rrggbb` and
  `rgb(r, g, b)` so the check binds.

### Markup shown as sample text

A class the page **shows** reads the same as one it **uses**. A screen
that displays markup as sample text —
`<code>&lt;div class="bg-[#abcdef]"&gt;</code>` in a tutorial or a
documentation panel — has that class read as if it were live, and the
literal inside it is reported as drift.

Escape the sample, or keep it out of the rendered HTML. A finding on a
sample cannot be waived, and rewriting the sample to clear the finding
would leave the screen showing markup nobody writes.

### Values that pass

These values are reported in none of the four kinds. They are CSS
inheritance and system keywords with no visual identity:

- `inherit`
- `initial`
- `unset`
- `revert`
- `currentColor` (case-insensitive)
- `transparent`
- `none`
- `0` (dimensionless)

So `font-family: inherit`, `border-radius: 0`, `box-shadow: none`,
`rounded-none` and `shadow-none` pass. A value that holds a `var(...)`
reference passes too: the value behind it is read where the page declares
it.

### Allowed expression forms

Express every styled surface as one of:

- A Tailwind utility the theme block names (`bg-primary`, `text-text`,
  `rounded-md`, `shadow-lg`, `font-display`). It references a `DESIGN.md`
  token by name and carries no value in the page.
- A `var(--name)` reference to a property of the theme block, only where no
  utility fits. Tailwind 4 writes a theme variable to the page only when
  some utility on the page uses it, so a `var()` to a property no utility
  uses resolves to nothing. Never declare a theme property again outside
  the block.

### Other envelope constraints

- No runtime dependency beyond the Tailwind and Lucide tags the
  envelope declares: no package install, no `<link rel="stylesheet">`,
  no further script tag. A single file loaded from a CDN has no package
  manager to run an install with, and CSS behind a `<link>` is not
  part of the reviewed file, so a literal there is drift nobody sees.
- Markup is not a dependency. Transposing a block from a component
  catalogue and re-binding its palette classes to `DESIGN.md` tokens is
  the expected way to build a screen. The command reads the values a class
  carries, not where the markup came from, so a transposed block passes
  once `bg-blue-500` becomes `bg-primary` and `rounded-xl` becomes
  `rounded-md`. Take the structure; re-bind the palette.
- One self-contained HTML file; embedded CSS / JS minimal.
- All declared UI contract screens reachable; loading / empty / error /
  success states representable.
- In every iteration without variants, the reviewer shows each screen at
  320 CSS pixels wide, at 200% zoom, with one row and a full page of rows, and
  with each data text at its declared length and as one unbroken string. Build
  so that nothing is cut off, covered or out of reach there: let a text wrap
  or break, or truncate it with a link or an expand control that shows the
  whole value, never a `title` attribute alone. A table may scroll inside its
  own container unless root `DESIGN.md` sets `table_narrow: stack`.
- Mark each region built from a listed component or a base component
  catalogue entry with `data-qfai-part`, its value the component's name or
  the entry's `id`. The reviewer brings each marked part into the states its
  entry lists, so give every state the screen can enter its own look.
- `designMdViolations[]` holds **one entry per distinct value**, not one per
  occurrence: a value repeated across N screens is one entry. Do not expect
  the count to track the number of places it appears.

### Plain text needs a reason

`npx qfai validate` reads `final/index.html` and the latest `iter-NN/index.html`
under `.qfai/prototype/` and reports, as an error, a plain text with no reason
comment directly before it, or directly before or first inside an element that
holds it; one reason before a paragraph, a list or a table covers every text in
it. Sample data in a static page is plain text too, except a data value: a text
of at most 20 characters in a `td` or `dd` that is not a sentence, such as
`ORD-1042` or `-`. Plain text is a literal text node outside a heading, `label`,
`button`, `a`, `legend`, `th`, `caption`, `option`, `summary`, `title`,
`script`, `style` and `role="alert"` or `role="status"`. Decide each text by
the plain-text procedure in the implementation UI guidance, which the
`prototyping-loop` step lists: a text the user needs, such as a result, a cost,
a consequence or an empty state's next step, stays with its reason; any other
text is first deleted, replaced or moved, and kept with a reason only when none
of those works.

```html
<!-- qfai-text: why=the fee is charged only on this step; without=users pay a fee they never saw -->
<p>A 2% fee applies to card payments.</p>
```

Both keys are required, no other key is allowed, and `why` and `without` say
different things. "Helps the user" is not a reason; the reviewer rejects a
generic one.

## Output layout

Write `.qfai/prototype/iter-NN/index.html` and nothing else. The reviewer
opens it in a browser; `prototyping-handoff` copies the confirmed one to
`.qfai/prototype/final/index.html`, which `/qfai-implement` reads.

A UI contract declaring N screens is satisfied by **one** `index.html`
containing N client-side routes — not N files. Each declared screen must
be reachable at its own contract `route`, so the reviewer can open it on
its own. Keep the contract `route` values as the product needs them, and
match the routing shape to what the server in use does with an unknown
path: a path route needs a server that falls back to `index.html`, and a
hash route (`/#/settings`) works on any static server.

### Restyle iterations

In a `restyle` iteration the project's app is the prototype. The HTML
envelope, the one self-contained file, the `<link rel="stylesheet">` ban and
"nothing else" above do not apply:

- Edit only the project's stylesheet and motion entry points, and record each
  file edited for the handoff. Values that root `DESIGN.md` does not declare
  are still findings.
- Write `iter-NN/index.html` as the list of live routes in scope: one link
  per declared screen, each with its absolute URL and the setup it needs, such
  as a login or seed data.
- The seed and pivot rules below do not apply as written. The first restyle
  iteration restyles the screens as they are, and a restyle `pivot` rethinks
  only the visual treatment: screens, fields and behaviour stay.
- Change only what the `restyleLevel` in `progress.md` allows: at `targeted`,
  only what the audit found, keeping the palette, type and layout; at `none`,
  only the refinements the user accepted, as `progress.md` lists them.
- Keep every text the screens show: figures, proper names, field values and
  copy. Changing displayed text, an icon or an image is not a restyle; report
  it as a change the contract needs.

Edit the aspects a stylesheet and motion reach in this order, and finish each
across every screen in scope before starting the next: spacing, color, type,
layout, details such as radius, borders, shadows and states, then motion.
Layout means only what the stylesheet arranges; new markup is a contract
change. The order follows what depends on what:

- Spacing comes first, because once the rhythm is right every other element
  reads differently.
- Type comes before layout, because a heading's size decides where it sits.
- Motion comes last, because it fits a screen that already works without it.

When nearly every rule changes, plan the aspects in this order and write the
result in one pass, as long as each aspect is applied.

### Scoped runs

When `progress.md` records a `runScope`, the run's first iteration starts from
a copy of `.qfai/prototype/final/index.html`, not from a seed, and each later
iteration builds on the previous one, whose out-of-scope parts are still
`final/`'s. Change only the in-scope screen routes and each in-scope shared
component wherever a screen route renders it, with the style only they use.
Leave everything else as `final/` has it, so the handoff can merge the
in-scope parts back. A `pivot` rethinks only what is inside the scope. A
change the scope needs outside those parts is reported, not made.

## The first iteration (seed)

Produce one self-contained `iter-NN/index.html` for the run's first
iteration (`iter-00` in a first run) that satisfies the spec
under the DESIGN.md tokens. Lead with the user's primary task;
respect `audience.do_not_look_like`.

Take the sample data from the examples that the in-scope UI contract's rules
cite: their figures, names and values. Where no example gives a value the
screen needs, write a neutral one, use it the same way on every screen, and
list it in `progress.md` as sample data no example supplies. A neutral value
is never a claim: invent no metric, customer count, customer name or
testimonial, which the design anti-pattern list names as invented proof.

When `progress.md` records `variants` other than `none`, the file holds each
listed variant of the in-scope screens:

- Each answers the same spec with a different structure: a different
  grouping, layout or navigation model. Variants that differ only in colour,
  spacing or copy are one variant.
- `?variant=<id>` selects one, and a small floating switcher changes it in
  place. The selection survives navigation between the screen routes, so
  every route of a variant is reachable with its `?variant=<id>`.
- The switcher is the only element outside the screens. Brand tokens stay
  locked in every variant.

The next iteration builds one prototype: the variant the user picked, the
parts they combined, or a pivot carrying their rejection. Drop the switcher.

## Later iterations

The user's answer comes first. The reviewer's `pivotDirective` is your
strong recommendation for everything the answer leaves open:

- `continue` — refine details, keep direction.
- `refine` — adjust within current direction; address
  `proseCritique`, `layoutAntiPatternsDetected`, or
  `designMdViolations` weaknesses.
- `pivot` — rethink IA and navigation flow. Discard prior screen
  layout, grouping, and traversal model; try a fundamentally
  different IA or flow. **Brand tokens stay locked.** Pivot is
  rewarded, not penalized.

Write to `.qfai/prototype/iter-(NN+1)/index.html`.

## Pivot guidance (what changes vs what does not)

| Locked (do not change)            | Mutable (iterate freely)                |
| --------------------------------- | --------------------------------------- |
| Color tokens (12 keys)            | Component selection and grouping        |
| Font families (sans/display/mono) | Screen layout and density               |
| Radii (4 keys), shadows (3 keys)  | Navigation pattern and back affordances |
| Voice, do/don't from DESIGN.md    | State coverage (loading/empty/error/ok) |
