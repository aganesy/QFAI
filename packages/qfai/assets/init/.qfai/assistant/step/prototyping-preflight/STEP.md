---
name: prototyping-preflight
owner: qfai-prototyping
purpose: "Confirm the UI contracts, the root DESIGN.md and the Playwright environment the loop needs, and write the theme the prototype is built on."
requires: [common-design-md]
---

# prototyping-preflight

Checks every precondition of the loop before the first iteration. It changes
no file but the design catalogue.

## Reads

- The UI contracts under `<contractsDir>/ui/` that `prototyping-grill` put in
  scope.
- Root `DESIGN.md`, through `common-design-md`.

## Writes

`.qfai/catalog/design.tokens.json` and `.qfai/catalog/theme.css`, through
`npx qfai catalog design`. The other CLI checks are read-only.

## Required Process

### Step 2-A — Verify contract preconditions

- The loop resolves **every UI-bearing UI contract in one invocation**, as
  `prototyping-grill` § Scope defines it. Run
  `npx qfai doctor --profile prototyping` to surface the resolved set. With
  zero UI-bearing contracts the run ends here, writes nothing, and says that no
  UI-bearing UI contract was resolved.
- Confirm `<contractsDir>/ui/` holds a Markdown UI responsibility or a structured YAML contract with screens.
- Run `common-design-md` § Check before building
  (`.qfai/assistant/step/common-design-md/STEP.md#check-before-building`). It
  stops on a missing, unparseable or sample `DESIGN.md`. Run only that section:
  this step does not author `DESIGN.md`.
- Run `npx qfai catalog design`. It writes the design catalogue from root
  `DESIGN.md`, and the head of every prototype page copies the `@theme` block
  of `.qfai/catalog/theme.css`. A failure stops the preflight with the
  command's message. The two files are committed with the work, and once they
  exist `npx qfai validate` also warns about a hex colour in a
  `uiux.surfacePaths` file that matches no token.

### Step 2-B — Verify environment preconditions

- Validate the dev server or static file server URL for `.qfai/prototype/`
  with `npx qfai doctor --profile prototyping --target-url <url>`. Doctor
  checks the target URL's format without contacting it.
- Take the iteration kind from the request: `restyle` when it changes only
  the styles and motion of screens the project already runs.
- For a `restyle` request, the live app must already be running. Also validate
  and check the live app's URL before the first iteration.
- After validating the URL, the preflight sends one `GET` to exactly that URL
  without following redirects, and waits up to 3 seconds. A status from 200
  to 399 passes. Any other status or no answer stops the preflight. It checks
  that one URL. A server that serves `.qfai/prototype/` with no
  `index.html` at its root can answer 404 on `/`, so pass a URL that answers
  200, for example `http://localhost:3100/iter-01/<screen>.html`. A server on
  one address family while `localhost` resolves to the other also fails the
  probe.
- Confirm every declared screen ID matches `[A-Za-z0-9._-]+` and does not
  contain `..`. The loop builds file names from it, so an ID that fails either
  test stops the run, naming the contract and the ID.
- Probe the project's own Playwright launcher through the
  `prototyping.playwrightCli` check of `npx qfai doctor --profile prototyping`.
  It probes `node_modules/.bin/playwright`, including its Windows variants,
  then `npx --no-install playwright --version`. Use the resolved launcher
  throughout the loop. A bare `npx playwright` can install a package mid-run.
- When that check fails, install nothing. The step stops and reports the
  missing Playwright launcher as a prerequisite, quoting the check's message.
  Installing it is separate setup the user authorizes, run with the project's
  own package manager.

Follow
`.qfai/assistant/rule/shared-skill-operating-baseline.md#gate-failure-autorepair-protocol`
for a failing doctor check.

## Gate

The step passes when `npx qfai doctor --profile prototyping --target-url <url>`
reports no error, with at least one UI-bearing contract resolved and a launcher
that does not install anything, and all required target requests pass.

When the request names the primary contract, that ID replaces the configured
one. The step checks it against the resolved UI-bearing contracts and stops,
naming the ID, when it is not among them. Doctor checks only the configured
value, so its error about `prototyping.primaryUiContract` is reported and does
not stop the step.

Two doctor errors do not stop it, and each is reported:

- an error about `prototyping.primaryUiContract`, refused or unresolved, when
  the request names the primary contract;
- inside a workflow run, a finding about a UI contract that does not serve the
  bound flow. With zero UI-bearing contracts the run ends
  here, and the later steps do not run.
