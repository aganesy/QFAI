# QFAI (Quality-First AI)

QFAI is a quality-first development kit for AI coding agents.
You describe a change to your agent in your own words.
QFAI works out which stages the change needs, runs them one after another, and stops only to ask what it cannot decide for you.
Invoking a stage skill such as `/qfai-sdd` yourself remains available as the expert path.

Modern AI coding agents can write code quickly, but they can also misunderstand requirements, drift from intended behavior, or “sound correct” while being wrong.
QFAI addresses these failure modes by taking every change through the same delivery loop, against one specification tree, and forcing objective checks.

- The story tree clarifies what to build, so the agent does not invent requirements while coding.
  Policy, business flows, stories, acceptance criteria and examples sit beside the contracts that enforce them.
- ATDD defines acceptance goals as executable scenarios, so correctness is measured rather than assumed.
- TDD enables a self-correcting loop: implement → run tests → fix → repeat.
- Traceability validation enforces that BF → US → AC → EX → tests → code stays aligned, reducing hallucination-driven drift.
- Result: higher output quality, fewer review cycles, and lower human supervision cost.

A project on the 1.x spec-pack layout moves to the story tree with the bundled `/qfai-migration-v1-to-v2` skill.
See [Keeping QFAI itself up to date](#keeping-qfai-itself-up-to-date).

## Installation

qfai is published on npm as **`qfai`**. Install it as a dev dependency:

```bash
npm i -D qfai
# or: pnpm add -D qfai / yarn add -D qfai
```

Let the package manager write the `devDependencies` entry. Do not hand-pin a version
here: `package.json#version` in the published package is the only version source.

> **Do not install from the GitHub repository.** A git specifier such as
> `"qfai": "github:aganesy/QFAI"` installs the private monorepo root as `node_modules/qfai`.
> That root ships no `bin` and no built `dist`, so nothing is runnable or importable.
> npm stops with `EUNSUPPORTEDPROTOCOL` before any install script runs, because the
> repository root declares a `workspace:` dependency npm does not support; the error does not
> mention QFAI. yarn refuses it with an explanatory error through a `preinstall` guard.
> pnpm, and any package manager that reports no user agent, do not, so avoid it yourself.
> Use the npm package.
> Standalone CLI inspection can use `npx qfai@latest <command>`;
> agent skills need a local installation, so `npx qfai` runs the version the project pins.

### The install script of `@jackchuka/mdschema`

`qfai` depends on `@jackchuka/mdschema`, the document-schema checker, which
declares a `postinstall` script. Recent npm and pnpm 10 report it as unapproved
on every install. QFAI does not need it to run where the checker's platform package installs: the
platform binary arrives as an optional dependency, which installs without any
script. The script only downloads a binary when that platform package is missing,
for example after `--omit=optional` or on a platform the package does not cover.
There, the checker cannot run until the script is approved.

pnpm 11 or later does more than report it. Its `strictDepBuilds` setting is on by
default, so `pnpm add qfai` and every later `pnpm install` exit with an error until
you approve the script or decline it.

To let the script run, approve it:

```bash
npm approve-scripts          # npm 11.16 or later: adds it to `allowScripts`
pnpm approve-builds          # pnpm 10.1.0 or later
```

For approvals saved to `pnpm-workspace.yaml`, pnpm 10.26.0 began updating an
existing `allowBuilds` map. pnpm 10.31.0 began creating that map if neither
`onlyBuiltDependencies` nor `ignoredBuiltDependencies` was configured. In
pnpm 10, approvals otherwise go to `onlyBuiltDependencies`. pnpm 11.0.0
began writing approvals to `allowBuilds` by default.

You can set `allowBuilds` directly on pnpm 10.26.0 or later. To keep the
script from running and let the install finish, decline it in `pnpm-workspace.yaml`:

```yaml
allowBuilds:
  "@jackchuka/mdschema": false
```

`npx qfai doctor` runs `mdschema --help` and reports an error, naming these
fixes, when the binary does not start.

QFAI pins this dependency to an exact version. A release that moves the pin
says so in its [release notes](#keeping-qfai-itself-up-to-date), so a project
that approves the script for each version can approve the new one before it
upgrades.

## Quick start

A fresh `qfai init` needs these on the machine before the first run:

- A Node.js version matching `^20.19.0 || ^22.13.0 || >=24.0.0` to run `qfai`.
- Python 3.10 or later, and [`uv`](https://docs.astral.sh/uv/). Init installs
  Graphify, the document graph runtime, with them.
- npm, which ships with Node.js. Init installs CodeGraph, the code graph
  runtime, with the npm of the Node.js that runs `qfai`.
- Network access to the npm registry, which serves CodeGraph, and to PyPI,
  which serves Graphify. Init downloads both on its first run; the graphs
  themselves are built later, when the graph commands first run.

> **Windows users:** `qfai init` creates symlinks internally.
> You must enable **Developer Mode** (Settings → System → For developers → Developer Mode: ON)
> before running `npx qfai init`, otherwise symlink creation will fail due to insufficient privileges.
> Init tries one symlink before it writes anything and stops with this instruction when Windows
> refuses it. `--dry-run` does not try it.

Creating missing governed assistant assets requires filesystem support and
permission for hard links. Init checks this before copying or migrating assets
and stops with recovery guidance when the check fails. `--dry-run` does not probe it.

```bash
npx qfai init
```

Then open your AI coding agent in the repository and describe the change in your own words:

> Let each customer register up to five notification addresses, with no duplicates.

If you only have an idea, say so: the run starts with a discussion that structures scope and open questions.

The agent announces the goal, the stages it will run and the files it may change, then runs them.
It asks you only what it cannot decide for you, such as whether to create a new story.
Answer its questions, or say `stop` to end the run.
The stages fill the seeded story tree and follow the project's Standard commands in
`<paths.contractsDir>/tech.md` (by default `.qfai/spec/03_contract/tech.md`) for its quality gates.

When the run ends, check the result:

```bash
npx qfai validate
npx qfai report
```

To drive the stages yourself instead:
Run `/qfai-discussion` and `/qfai-sdd` to fill the seeded story tree.
See [Invoking a stage directly](#invoking-a-stage-directly-expert-path).

## Operating model (free-text entry)

You state the change once, in your own words.
The `qfai-run` skill reads it into facts: what it asks for, its risks, and how sure that reading is.
`npx qfai workflow plan` then picks one of the fixed routes from those facts by ordered decision rules
and returns the route's plan, writing nothing. The session runs each step of the plan in order.
It asks you to make decisions only you can make and to approve each release. You type no stage name.

`npx qfai init` adds a hook that states this on a session's first prompt and repeats it in one line
on every later prompt: a request that names no skill goes to `qfai-run`. Claude Code reads it from `.claude/settings.json` and Codex from `.codex/hooks.json`.
`qfai-run` plans every such request, the lightest included: a question that one command or one
file read answers gets a plan too, and a question about the project plans an answer without
changes. A message that is not a request, such as an automated notice, gets no plan; a notice that
delivers a result a step was waiting for resumes that step.
An existing `.codex/hooks.json` gains the hooks the way `.claude/settings.json` does.
Codex runs a project's hooks only after you review and trust them with `/hooks`.

It also adds `permissions.allow` entries to `.claude/settings.json`: one `Skill(<name>)` for each
shipped skill, and the launcher as `Bash(npx qfai:*)`, `Bash(yarn exec qfai:*)` and
`Bash(yarn qfai:*)`. Without them a non-interactive Claude Code run refuses the skills. Claude Code
accepts no wildcard for a skill name, so `Skill(qfai-*)` never matches and each name is listed.
Remove an entry you do not want; the next `npx qfai init` adds it again. The launcher entries match
the command text, not the package the command runs: Claude Code does not check which `qfai` it
resolves to. `npx qfai` runs the checkout's `node_modules/.bin/qfai` when there is one; without
it, npx runs a copy outside the checkout or downloads one from the npm registry, and the entry
allows that run without asking. `yarn qfai` runs a `qfai` script of `package.json` before a binary
of that name. `yarn exec qfai` runs the first `qfai` on `PATH`, with the binaries of the checkout's
installed dependencies put in front of it, so in a checkout with no install it runs a global
`qfai` without asking. The hook below warns when the checkout has no install of its own.

A third hook checks that this checkout has its own `node_modules/.bin/qfai`, or `.pnp.cjs` beside a
`package.json` that lists `qfai`, looking up to the git root only. A fresh clone or a new worktree has no install, and `npx qfai` would then run the copy of a
parent directory. Where it is missing the hook says to run the project's install command, or
`npm i -D qfai` when `package.json` does not list `qfai`.

- Every run on a route runs the same steps. A step with nothing to do records why and passes.
- Two modifiers, `gate:user` and `gate:release`, can add a stop for your approval. They never change the steps, and a run never loses one.
- A question, a duplicate, a request missing information or an operation only a person can run
  takes a route that changes no file, run by `qfai-triage`.
- When a diagnosis shows the work is on the wrong route, it moves at a point its route
  declares. A third move asks you first.

The package ships one plan file per route under `assets/defaults/workflows/`,
named after the route.

- Say `stop` to end the work.
- You are asked only which route a request that reads two ways should take, each decision that
  contradicts a specification, a contract or a recorded decision, cannot be taken back or rests
  on product intent nothing written states, each release, and a fact only you hold. Every other
  decision is taken and listed in the final report.

`workflow.mode` in `qfai.config.yaml` sets how far the entry goes:

| Mode     | What the entry does                                    |
| -------- | ------------------------------------------------------ |
| `active` | The default. Runs the stages one after another         |
| `shadow` | Says what the request asks and why, and writes nothing |
| `off`    | Plans nothing. You invoke the stage skills by name     |

### Invoking a stage directly (expert path)

You can still run one stage yourself by typing its skill, for example `/qfai-sdd`.
The stage then runs on its own and stops when it is done, and you choose the next one.
A custom skill is a reusable task instruction set for your AI coding agent.
The agent reads QFAI assets under `.qfai/assistant/` and writes story-tree documents, tests and code.

### Where the skills live

- QFAI canonical skills (SSOT): `.qfai/assistant/skill/**` (may be overwritten when you re-run `qfai init --force`).
- QFAI does not create local override scaffolds. Project-specific guidance belongs in your repository's normal agent docs, or is created explicitly by your AI workflow.

### Minimal custom skill set

QFAI includes a small set of custom skills (stored under `.qfai/assistant/skill/`) designed to keep the workflow opinionated and repeatable.

- **qfai-run**: The free-text entry. Takes a change stated in your own words through the steps of
  the plan the CLI returns, and reports what changed and each gate's verdict.
- **qfai-triage**: Answer a question, close a duplicate, ask for missing information, split a
  request, group automated reports, take in a security report or hand over an operation only a
  person can run. It changes no tracked file, and records any work needed as a follow-up request.
- **qfai-maintain**: Fix a typo or other non-normative text inside a run, and show that no
  behaviour changed.
- **qfai-configure**: Analyze the repository (language, frameworks, test layout, directory structure)
  and adjust `qfai.config.yaml` accordingly (especially `testFileGlobs`).
  Run this once right after `npx qfai init`, and re-run it when the repository structure changes.
- **qfai-discussion**: Research and interview the user to settle the scope of an idea. It writes the
  questions, answers and agent decisions to the run's deliberation record under
  `paths.deliberationDir` (`.qfai/deliberation/` by default), a tracked memo nothing cites, and the
  questions it leaves open to `open-questions.md`.
- **qfai-sdd**: Triage requirements against the existing story tree. Write
  policy, business flows, stories with AC and EX, then enforcing contracts with
  BR. Record decisions that meet the recording test (hard to reverse,
  surprising without context, a real trade-off) and unresolved questions in
  the two root tables. The deliberation record is input; the story tree is the execution SSOT.
- **qfai-prototyping**: Build and review every UI-bearing contract and its
  screens with the user, one iteration at a time, until the user confirms the
  prototype. No command certifies it. The loop's files stay under
  `.qfai/prototype/`, and the primary UI contract is a selection pin, not a
  limit on coverage.
- **qfai-implement**: Implement a BF through EX tests and a Red, Green,
  Refactor cycle for each example. Its E2E test for the BF and its integration
  test for each AC are written first with empty bodies, and their
  bodies later.
- **qfai-migration-v1-to-v2**: Move an existing spec-pack project to the
  story tree with twelve bundled scripts. Preview and apply each step, then
  resolve items retained in the migration reports. The last two install the
  free-text entry and check that `qfai-run` can start a run. The last also
  lists the tracked project files that still name a 1.x path. The installed
  `.qfai/assistant/skill/qfai-migration-v1-to-v2/references/migration-guide.md`
  defines the plan and report. This skill is not
  a CLI command. See the [2.0.0 migration guide](https://github.com/aganesy/QFAI/blob/main/packages/qfai/docs/MIGRATION-2.0.0.md).
- **qfai-verify**: Run documented quality gates and report the reviewer-approved result.
- **qfai-grilling**: Interrogate a design before it is fixed, one round of open decisions at a time,
  reading from the repository what it can rather than asking. A stage that needs a design settled
  starts it, and so does a request to grill or stress-test a design.
- **qfai-grill**: Interview you about a design, a product direction or a piece of writing, one round
  of open decisions at a time, until you confirm or close the session. It needs no repository and
  writes no file. The agent never starts it on its own, so a free-text request does not reach it:
  type it with its subject, for example `/qfai-grill the retry policy for failed payments`.
- **web-research**: Research a topic on the web in eight stages: search, rank and fetch pages,
  extract and sanitize their content, cache it, cross-check the claims, and cite each source.

On a project with the old spec layout, `qfai init` installs the migration skill
without seeding a competing `.qfai/spec/` tree. Run the skill before adopting
the new layout.

### Workflow sequence (example)

This sequence follows one change from the first prompt to the completion report.

```mermaid
sequenceDiagram
participant O as Operator
participant AG as AI Agent
participant W as npx qfai workflow
participant R as Repo (codebase)

O->>R: Run npx qfai init
R-->>O: Story tree and assistant kit installed

O->>AG: Describe the change in your own words
AG->>W: plan, with the facts read from the request
W-->>AG: The route the rules chose, and its plan
AG-->>O: The goal, the stages in order and the files it may change

loop Each stage of the plan
AG->>R: Run each step: story tree, tests, implementation or verification
opt A decision point reaches a critical decision
AG-->>O: Ask the decision
O->>AG: Answer
end
end

AG-->>O: Final report
```

Notes on the skills.

- Every skill replies in your language.
- A skill that leaves the next step to you ends with a question that lists the next actions, the recommended one first.
- Except `qfai-discussion`, each skill reads the project context (architecture, tech stack, test framework, repo structure) before it writes artifacts or code.
- The agent you talk to does the work itself: research, design, the specification, code, tests and documentation.
  It starts a sub-agent only for an independent judgement, such as a review, or for two or more parallel units that pass the parallel-unit gate.
- Decisions worth recording live in `.qfai/spec/decisions.md`;
  unresolved questions live in `.qfai/spec/open-questions.md`.
- Agent cards under `.qfai/assistant/agent/` define the four reviewers and the one `fullstack-engineer` worker a parallel unit runs on.

## Specifications and contracts (SDD)

QFAI keeps policy, behavior and enforcing contracts in one story tree under `.qfai/spec/`:

```text
.qfai/spec
├── 01_policy
│   ├── objective.md
│   ├── initiative.md
│   ├── principle.md
│   ├── constraint.md
│   └── glossary.md
├── 02_business-flow
│   ├── business-flows.md
│   └── business-flow-NNNN
│       ├── business-flow.md
│       ├── user-stories.md
│       └── user-story-NNNN-NNNN
│           ├── 01_User-story.md
│           ├── 02_Acceptance-Criteria.md
│           └── 03_Example.md
├── 03_contract
│   ├── contracts.md
│   ├── tech.md
│   └── <api | cli | db | ui>
│       └── <kind>-NNNN-<slug>.<ext>
├── decisions.md
└── open-questions.md
```

- `01_policy/` holds objectives, initiatives, principles, constraints and terms.
- `02_business-flow/` holds the flow index, each BF and its user stories. Each
  story has `01_User-story.md`, `02_Acceptance-Criteria.md` and `03_Example.md`.
- `03_contract/` holds the contract index and API, DB, UI and CLI contracts.
  The directory sets a contract's kind, and its ID is `<KIND>-NNNN`, such as
  `API-0002`, with a number no other contract of that kind uses: each kind
  counts from `0001` on its own. The file is named
  `<kind>-NNNN-<slug>.<ext>`. A BR is defined in the contract that enforces
  it, as `BR-<KIND>-<contract number>-NNNN`, such as `BR-API-0002-0001`. The brand design is the
  repository's root `DESIGN.md`, and each screen is a `ui/` contract.
- `decisions.md` and `open-questions.md` record project decisions and open
  questions in append-only four-column tables.

The IDs are `BF-NNNN`, `US-NNNN-NNNN`, `AC-NNNN-NNNN-NN` and `EX-NNNN-NNNN-NN`.
The traceability chain is BF → US → AC → EX, with BR → EX from the contracts.
Each EX names one AC in its story; every AC has an EX, and every EX is cited by
a BR. A BR cites only EX, only code and tests cite a BR, and a contract never
names an implementation file. Validation checks this chain and the independent
BF, AC and EX test obligations.

## SSOT boundaries

```mermaid
flowchart LR
  P[".qfai/spec/01_policy/**"] --> V["qfai validate"]
  F[".qfai/spec/02_business-flow/**"] --> V
  C[".qfai/spec/03_contract/**"] --> V
  T["tests/**"] --> V
  V --> R[".qfai/report/**"]
```

- Story and policy SSOT: `paths.specsDir` (`.qfai/spec/` by default).
- Contract SSOT: `paths.contractsDir` (`.qfai/spec/03_contract/` by default).
- Project quality-gate commands: `<paths.contractsDir>/tech.md#standard-commands-copy-paste`.
- Report outputs (`.qfai/report/**`) are derived artifacts and not SSOT.

## What you can do (CLI commands)

- `npx qfai --version` (alias `-V`)
  - Prints the installed QFAI version to stdout and exits 0. It works anywhere, including outside a project
    with no `qfai.config.yaml`. The same value is also available as the `version` field of
    `npx qfai doctor --format json`.
- `npx qfai init`
  - Creates the QFAI workspace under `.qfai/` and installs the assistant tree
    (`assistant/rule/`, `skill/`, `step/`, `agent/` and `prompt/`), plus `qfai.config.yaml`.
  - Options:

    | Flag              | Effect                                                                                                                                                                                                                                                                                                                                                              |
    | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
    | `--dir <path>`    | Output directory (default: the current directory). Wins over `--root` when both are given.                                                                                                                                                                                                                                                                          |
    | `--root <path>`   | Every other command reads this as the target directory; `init` reads it as the output directory too, but only when `--dir` is omitted.                                                                                                                                                                                                                              |
    | `--force`         | Overwrite the shipped skills, steps, agents and rules, the rule masters under `.agents/rules/`, their host wrappers, and generated Copilot instructions, whether or not you edited them. Project content, `qfai.config.yaml`, `DESIGN.md`, `AGENTS.md` are preserved. The managed `.gitignore` block and `core.symlinks` setting are repaired on every non-dry-run. |
    | `--dry-run`       | Report what would change and write nothing.                                                                                                                                                                                                                                                                                                                         |
    | `--yes`           | Reserved for a future interactive mode; no behavioural difference today.                                                                                                                                                                                                                                                                                            |
    | `--verbose`       | Expand the run report's `skipped` list to the full path listing. Off by default, so a no-op re-run prints the skip count and a pointer to this flag instead of every shipped asset path. It does not gate the written or removed listings: those are printed whenever they have entries, with or without this flag.                                                 |
    | `--help`, `-h`    | Print the CLI usage banner and exit without writing anything. Accepted by every command, `init` included, and handled before the command runs.                                                                                                                                                                                                                      |
    | `--version`, `-V` | Print the installed QFAI version to stdout and exit 0. Accepted by every command, `init` included, and handled before the command runs, so it works outside a project too.                                                                                                                                                                                          |

- `npx qfai validate`
  - Validates the story tree, contracts and test obligations, writes `.qfai/report/validate.json`,
    and appends run logs to `.qfai/report/run-*/`; use `--fail-on error` (or `--fail-on warning`) to turn it into a CI gate,
    and `--format github` to emit GitHub-friendly annotations.
    When the installed qfai is not the version the lockfile pins, it stops with exit 1 before it runs, even under `--fail-on never`.
    Use `--flow BF-0001` to scope a run to one business flow.
    Use `--profile discussion|sdd|prototyping|atdd|tdd|verify` for local skill-owned checks; CI should use default/full validation (or `verify` / `tdd` for the dedicated CI gates).
- `npx qfai report`
  - Produces a human-readable report (`report.md` by default) or an internal JSON export (`report.json`) from `validate.json`; use `--base-url` to link file paths in Markdown to your repository viewer.
    Use `--flow BF-0001` for a report scoped to that flow.
    Exits non-zero when the reported findings cross the gate (`validation.failOn`, default `error`); use `--fail-on never|warning|error` or `--strict` to override it.
- `npx qfai doctor`
  - Diagnoses configuration discovery, path resolution, glob scanning, and `validate.json` inputs before running validate/report; use `--fail-on` to enforce failures in CI.
    `--profile prototyping` adds preflight checks for the primary UI contract, design contract readiness,
    active agent-wrapper integrations, shipped role-input readiness, Playwright CLI launcher resolution and probing,
    and target URL reachability.
- `npx qfai db-drift`
  - Compares the DB contracts with the project's migrations as schemas. It applies the `.sql` files
    under `<paths.contractsDir>/db/`, in the order their `-- Depends on:` lines give, to one empty
    database, and the `.sql` files under `paths.migrationsDir`, in filename order, to another. It
    then reports each column found on one side only, and each column both sides declare with a
    different type, nullability or default.
  - Set `paths.migrationsDir` in `qfai.config.yaml` first, for example `migrationsDir: db/migrations`
    under `paths:`. It has no default. Without it, or with no `.sql` file on either side, the
    command says there is nothing to compare and exits 0.
  - The database engine is PGlite, an in-process Postgres build. qfai does not install it: add it to
    the project with `npm i -D @electric-sql/pglite`. It is loaded only when this command runs, and
    `qfai validate` never starts it.
  - Example: `npx qfai db-drift --format json --out .qfai/report/db-drift.json`. The text output, the
    default, gives a count and then one line per difference, grouped by table. `--format json` gives
    one JSON object with `differences` (each with `kind` `only-in-contracts`, `only-in-migrations` or
    `differs`, and its `table` and `column`), `failures` (the files that would not apply) and
    `applied` (the files applied on each side). With nothing to compare it gives
    `{ "status": "out-of-scope", "reason": ... }`. `--out <path>` writes the output to that file
    instead of standard output.
  - Exit codes: 0 (no difference, nothing to compare, or a difference under `--fail-on never`),
    1 (the contracts and the migrations differ), 2 (the comparison could not be made, even under
    `--fail-on never`: `qfai.config.yaml` has an error, a file on either side would not apply, or
    the engine or the schemas could not be read). `--fail-on` takes `error`, the default, or `never`.
- `npx qfai session-review`
  - Counts what this project's own Claude Code and Codex transcripts show, for the session review in
    `.agents/rules/session-feedback.md`: the QFAI reminders shown, the rule, skill and step files
    read, the tool errors with their finding codes, the `qfai` commands with their exit status, the
    structured questions asked, and the typed turns after the first that match a fixed list of
    correction words. It reads local files only, sends nothing anywhere, and prints counts and
    matched words, never message text. With no option it reports, for each agent, the session whose
    transcript changed last; `--agent claude|codex`, `--session <id>` and `--since <value>` choose
    others. `--since` takes an ISO 8601 date, read as midnight UTC, or a date and time with `Z` or
    an offset. The report goes to standard output, or to `--out <path>`; `--format json` gives JSON.
    `CLAUDE_CONFIG_DIR` and `CODEX_HOME` move where the transcripts are looked for. Exit codes: 0 (a
    report, or no session found), 2 (a usage error, or `--session` names no session of the project),
    1 (a transcript, `.agents/rules/reminders.json` or the `--out` file could not be read or
    written, or `reminders.json` is not a JSON object).
- `npx qfai catalog components`
  - Writes `components.yaml` under `.qfai/catalog/`, the list of components the `.tsx` and `.jsx` files
    `uiux.surfacePaths` selects export: each with its file, its props, and the `@source`, `@reason`,
    `@states`, `@pattern` and `@a11y` tags of its doc comment. The file is sorted and byte-stable, so
    commit it. `--check` writes nothing and exits 1 when the committed file is missing or out of date.
    It reads JSX with the project's own `typescript`. Once the file exists, `qfai validate` warns about
    a component with no source, two components for one pattern, a raw `<button>`, `<input>` or
    `<select>` a listed component replaces, a stale catalogue, a hand-written `role="dialog"`,
    `role="menu"`, `role="tablist"` or `aria-modal` where a catalogue is installed, and a listed
    interactive widget with no `@a11y` (`QFAI-COMP-001` to `QFAI-COMP-006`).
- `npx qfai catalog design`
  - Writes `design.tokens.json` and `theme.css` under `.qfai/catalog/` from root `DESIGN.md`: the
    tokens in the Design Tokens Community Group 2025.10 format, and the same tokens as a Tailwind 4
    `@theme` block for the app to import. Edit `DESIGN.md`, run the command and commit both files.
    `--check` writes nothing and exits 1 when either is missing or out of date; a missing or unparsable
    `DESIGN.md` exits 1. Once either file exists, `qfai validate` warns when one is out of date with
    `DESIGN.md` and about a hex colour in UI source that matches no token (`QFAI-DCAT-001` to
    `QFAI-DCAT-003`). With or without the files, it warns about a colour, font family, radius or
    shadow in a current prototype page that `DESIGN.md` does not state, and about a page whose
    `@theme` block is not the generated one (`QFAI-DCAT-004` to `QFAI-DCAT-008`).
- `npx qfai workflow plan`
  - The route planning behind the free-text entry. It prints one JSON document: the route's stages
    and step files with its decision, release and branch points, the candidate routes of an unsure
    extraction, or a refusal. It starts nothing and writes no file. Give it one of these forms:

    | Form                          | Plans                                                                                                                                                                                                         |
    | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
    | `--in <path>`, or `--in -`    | The route a request's extraction gives, read from the file or from standard input.                                                                                                                            |
    | `--route <route>`             | The named route on its own.                                                                                                                                                                                   |
    | `--route <route> --in <path>` | The route chosen from an unsure extraction's candidates, with that extraction: the plan gains the stages its artifacts need, and a route that cannot serve them is refused. Use it when you pick a candidate. |
    | `--order`                     | An operation on finished work, with no extraction.                                                                                                                                                            |

    Any other combination is refused. Exit codes: 0 (a plan or candidates), 2 (input refused),
    1 (the `--in` file cannot be read, or a shipped plan does not load).
- `npx qfai sdd preflight`
  - Runs the Stage 0 gate of `/qfai-sdd`: selects the source, resolves the blockers, and writes the summary
    run-scoped at `<paths.outDir>/preflight/run-<timestamp>/preflight_summary.md`
    (`.qfai/report/preflight/run-<timestamp>/preflight_summary.md` by default; the run reports the path it wrote),
    then refreshes `<paths.outDir>/preflight_summary.md` as the latest-run pointer. Exits 1 when the result is
    `blocked` (use `--fail-on never` to report without failing); `--format json` emits the machine-readable
    result on stdout.
    When the installed qfai is not the version the lockfile pins, it exits 1 before it runs, even under `--fail-on never`.
  - The source is the deliberation record `--record <path>` names: the run's own record, the one the work
    order names, or the one the user names. A bare record name is read against `paths.deliberationDir` first,
    then the project root; a name with a path separator is read against the project root. Without
    `--record`, the source is the imported specification `--import <path>` names.
  - With neither, the result is `blocked`, and the blocker lists the records under `paths.deliberationDir`
    without choosing one. A named file that cannot be read also blocks. The next command is
    `qfai sdd preflight --record <path>` when records exist, and `/qfai-discussion` when there are none. A record that leaves a question open
    or contradicts itself is still `ready`: SDD states each gap in its report.
  - `--assume <text>` (repeatable) records carry-over open questions / assumptions in the summary. Without it
    the carry-over list already present in the `<paths.outDir>/preflight_summary.md` pointer is preserved, not
    overwritten. A pointer that is a symbolic link is not read: it is replaced, and nothing is carried over from it.

## Test annotations

`qfai validate` checks three independent obligations from the story tree:

| Artifact             | Test annotation        | Required layer                   |
| -------------------- | ---------------------- | -------------------------------- |
| Business flow        | `QFAI:BF-0001`         | E2E                              |
| Acceptance criterion | `QFAI:AC-0001-0001-01` | Integration or API               |
| Example              | `QFAI:EX-0001-0001-01` | A selected test file outside E2E |

The layer directories follow `paths.testsDir` in `qfai.config.yaml`; `tests/`
is the default. `validation.traceability.testFileGlobs` selects test files.
An annotation for an unknown ID or in the wrong layer is an
error. A `Test exception:` decision row can exempt a specific BF, AC or EX;
validation reports that exemption. The former `QFAI:SPEC-...` and contract
annotations do not satisfy these obligations.

## Configuration

Configuration is stored at the repository root as `qfai.config.yaml`; you can change paths, traceability policies, and validation policy.

`uiux.audit.slopDetection` is deprecated. The configuration loader checks that it
is a boolean and retains it for compatibility. The retained boolean has no effect
on validation or prototype review. Define visual tokens and brand guidance in the
root `DESIGN.md`.
The `qfai-prototyping` review checks prototypes against that file and the
shipped layout anti-pattern registry.

Example: override paths and traceability globs.

```yaml
paths:
  contractsDir: .qfai/spec/03_contract
  specsDir: .qfai/spec
  deliberationDir: .qfai/deliberation
  outDir: .qfai/report
  skillsDir: .qfai/assistant/skill
  srcDir: src
  testsDir: tests
validation:
  failOn: error # error | warning | never
  staleTerms: # terms the specs must no longer state, such as a rejected option
    - SMTP
  diagramBudget: # the largest Mermaid diagram before qfai validate warns
    nodes: 12
    edges: 16
  traceability:
    testFileGlobs:
      - "src/**/*.test.ts"
      - "tests/**/*.spec.ts"
    testFileExcludeGlobs:
      - "**/fixtures/**"
uiux:
  surfacePaths: # the paths that render a user-visible surface; [] for none
    - "src/components/**"
```

Notes.

- `validation.staleTerms` lists terms a project no longer wants in its specs. `qfai validate` warns on each line of a spec document that states one, apart from `decisions.md` and `open-questions.md`.
- `validation.diagramBudget` sets the node and edge limits of one Mermaid diagram (defaults: 12 nodes, 16 edges).
  `qfai validate` warns (`QFAI-FLOW-006`) on a flowchart, sequence, state, entity-relationship, class or mind-map
  diagram above either limit, with a remedy the document allows: a business flow moves branches into its
  alternate-path list, any other document splits the diagram into an overview and detail diagrams.
- `validate.json` is a **public** surface: its keys are documented in
  `.qfai/assistant/skill/qfai-verify/references/validate-json-schema.md`.
  Changes to its keys follow the `@api` classification in
  `.qfai/assistant/rule/change-classification.md`. The `message` text and
  issue order are not stable; match on `issues[].code`.
- `report.json`, `doctor.json`, and `run-*` JSON logs are internal exports and are not a stable external contract; prefer `report.md` for integrations that must survive tool upgrades.

## Dependency security

The glob-matching dependency `braces` has an unresolved
[stack-exhaustion denial-of-service advisory](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm).
QFAI accepts this residual risk only for reviewed project patterns and paths,
trusted configuration and trusted SDK callers. This is risk acceptance, not a
clean audit or proof that QFAI is unaffected. Reproduction and exploitation in
QFAI remain unverified.

Review include, ignore and negative patterns, constructed paths and SDK inputs.
`validateProject` accepts a caller-supplied `ConfigLoadResult` without invoking
the configuration loader; the caller must review those values too. Catching
errors and limiting results after glob expansion do not defend against stack
exhaustion during expansion.

Untrusted pull requests, externally supplied configuration and service request
inputs are outside this acceptance. Review those inputs and restrict access;
do not expose glob processing to them until your mitigation and security review
cover them.

Reassess the risk when a compatible patch becomes available or untrusted input
is needed. A forced downgrade to `qfai@0.4.0` is not a compatible fix for the
current major API; do not apply it through `npm audit fix --force`.

## FAQ

- Q: A story directory fails validation.
  - A: Keep exactly `01_User-story.md`, `02_Acceptance-Criteria.md` and
    `03_Example.md` in it. Match its `US` ID to the parent BF number, and
    match each AC and EX ID to that story.
- Q: Validation reports a broken AC, EX or BR link.
  - A: Give each EX one `AC-Ref` in the same story, give each AC an EX, and
    cite every EX from a BR in its enforcing contract. List every contract
    file in the contract index at `<paths.contractsDir>/contracts.md`.
- Q: An old spec-pack project reports `QFAI-LAYOUT-001`.
  - A: Run `/qfai-migration-v1-to-v2`. The detector reads the configured
    `paths.specsDir`. Set that path to the old tree when the project has no
    existing setting; the new default is `.qfai/spec/`.
- Q: `/qfai-sdd` requires approval for a proposed change.
  - A: Record its scope and source in a `decisions.md` row. CREATE, DELETE,
    SPLIT, MERGE, SUPERSEDE and UPDATE:REMOVE require explicit approval before
    the dependent write. A rejected option stays recorded.

## Continuous integration

QFAI generates integration wrappers under `.agents/**`, `.claude/**`,
`.github/**`, and `.codex/**`.
`npx qfai init` also installs three GitHub Actions workflows,
`.github/workflows/qfai-validate.yml`, `.github/workflows/qfai-tests.yml` and
`.github/workflows/qfai-docs.yml`.
It writes exactly those three files into that directory and touches nothing else
there, and all three open with a ``# Generated by `qfai init` `` line. All three trigger on
every push to `main` or `master` and on every pull request, and all three run on the
runner `vars.QFAI_CI_RUNNER` names (`ubuntu-latest` when you set nothing).

`npx qfai init` writes a workflow again whenever its file is missing. To stop it
writing one, set `workflow.skipShipped` in `qfai.config.yaml` to a list of file
names, for example `[qfai-tests.yml]`, and delete the file.

- `qfai-validate.yml` runs `npx qfai validate --profile full --fail-on error`,
  and on a pull request also `npx qfai validate --profile drift --fail-on error`,
  as a second step of the same job. The `full` profile evaluates every gate group
  except drift, so without the second run nothing there could fail on a downstream
  edit to upstream SSOT. The second step runs after a failing first one, so one run
  reports both profiles, and the dependencies are installed once.
  It installs dependencies from whichever lockfile the repository has (pnpm /
  yarn / npm) and falls back to `npm install` when there is none, and it takes
  the Node version from your `.nvmrc` or `.node-version`, warning and
  continuing on Node 20 when you have neither. The pnpm route is the one
  precondition it stops closed on: the pnpm setup action resolves the pnpm
  version from `package.json#packageManager` and from nowhere else, so a tree
  holding a `pnpm-lock.yaml` with no such field fails the job with an
  annotation naming the field rather than reporting a validation it never ran.
  Declare `"packageManager": "pnpm@X.Y.Z"` so CI matches the version you
  develop against. The `full` profile includes the test stub gate
  (`QFAI-TEST-001` for a todo, `QFAI-TEST-003` for a skip), so the job can fail
  your default branch on findings your existing CI never checked. See
  "Skipped and todo tests" below for what the gate reports and what it cannot see.
- `qfai-tests.yml` declares one lane per test layer (unit, component,
  integration, api, e2e) and runs none of them until you opt in: a lane runs
  only when your `package.json` declares the matching `test:<layer>` script
  **and** a name-only diff against the base commit selected that lane. On a
  repository that declares no such script it executes nothing.
- `qfai-docs.yml` checks the SHAPE of your SDD documents and the syntax of every
  Mermaid diagram in them — the two questions markdownlint cannot answer, because
  it validates the Markdown around a fenced block and treats the block's body as
  opaque text. See "Document quality" below for what each half checks. It shares
  the validate lane's install and Node-version behaviour, including the same
  pnpm precondition. It runs only when the change could reach what it checks: a
  change whose every path is code no document check reads — a `.ts` file, a
  stylesheet, an image — skips both checks and the installs they would pay for,
  and any other change, or any doubt about the diff, runs them. It runs files out
  of the QFAI package rather than the `qfai` bin, so it needs the package on
  disk: when your install has not already put one there it fetches QFAI itself,
  saving nothing to your manifest. If you do depend on QFAI, the lane reports the
  rules of the version you pinned and never replaces it. The checkers it runs go
  into a directory of their own under `tmp/`, never into your `node_modules`, so
  the lane works with whichever package manager laid that tree out. It installs
  them with `--ignore-scripts`.

A push to `main` or `master` runs the test lanes and the document checks again by
default, because nothing in the files can tell whether that commit passed a pull
request first. If your branch protection requires these checks before every merge,
set the repository variable `QFAI_CI_PUSH_POLICY` to `protected`: the push then runs
neither, and `qfai validate` still runs as the post-merge check. If you run
`qfai validate` in a post-merge job of your own, set it to `none` instead: the
push then starts no job of the validate workflow either.

`protected` is safe only when GitHub requires the branch to be up to date before
a pull request can merge: the branch protection option "Require branches to be up
to date before merging", called `strict` in the API. Without it, two pull requests
can each pass on their own and break the branch once both are merged. One that
changes a function signature and one that starts calling the old signature is the
usual case. The default branch is then red while every pull request was green.

Requiring up-to-date branches makes every parallel pull request update and rerun
after each merge. If that costs too much, there is a middle option between running
the full lanes again and running nothing: keep `QFAI_CI_PUSH_POLICY` at
`protected`, and add a small post-merge job of your own to a workflow you
maintain.

- It runs only what can break when two pull requests combine: the type check, and
  the schema or contract consistency checks. The shipped `qfai-validate.yml`
  already runs the validator on every push, so the job does not repeat it.
- It installs dependencies once, and uses one concurrency group with
  `cancel-in-progress: true`, so a newer push cancels an older run. The newest
  commit contains the older ones, so nothing goes unchecked.
- It leaves out the test suites. A break that only they would catch shows up on
  the next pull request, which fails on code it did not change. In one project the
  job took about two billed minutes where the full lanes took about 29.

All three files are copied create-only — `qfai init` writes a workflow only
where no file of that name exists, and never overwrites one, not even with
`--force` — so edit them freely. A workflow you delete is written again by the
next `qfai init`. A workflow an earlier version shipped and this one does not is
listed by `qfai init` and left for you to delete.

A corrected template therefore does not arrive on its own. Take the packaged copy
yourself, or delete yours and run `qfai init`:

```bash
cp node_modules/qfai/assets/init/root/.github/workflows/qfai-docs.yml .github/workflows/
```

Read your own edits out of the old copy before you replace it. Neither route
merges them.

`npx qfai doctor` warns about each installed workflow whose text differs from
the packaged copy. The warning gives the number of differing lines, the jobs
that differ, each pinned action whose version differs and the file's current
digest. To keep a difference on purpose, list the file with that digest and a
reason in `qfai.config.yaml`; doctor then reports it as `info` with that reason
instead of a warning:

```yaml
workflow:
  acceptedDrift:
    - file: qfai-docs.yml
      digest: <the digest doctor printed, sha256:…>
      reason: We run our own docs lane.
```

When the file changes again its digest no longer matches, and doctor warns
again with the new digest. An entry without a digest or a
reason, or a file outside the shipped set or listed twice, is a configuration
error and accepts nothing.

On any other CI platform, configure the job yourself and run:

```bash
pnpm ci:gate
pnpm check-types:future
# or, minimum gate only:
npx qfai validate --fail-on error
```

Document quality.

`qfai-docs.yml` checks the structure of story-tree Markdown and the syntax of
Mermaid diagrams. An acceptance-criteria file without a Gherkin scenario, an
example table without `AC-Ref`, or a malformed flow diagram needs more than
Markdown formatting checks.

- **Document shape** comes from the schemas the package ships in
  `assets/mdschema/`, one per story-tree document. A schema is closed: it fixes
  the headings, their order, and the one kind of content each section holds,
  and a section it does not name fails. They are the schemas the `qfai-sdd`
  templates are written to, so a document authored from its template passes by
  construction. No document may opt out. The driver reads `paths.specsDir` and
  `paths.contractsDir` from your `qfai.config.yaml`, so a relocated story tree
  is covered without editing the driver.
- **The lane is required.** `npx qfai validate` runs the same shape check and
  reports each violation as `QFAI-DOCSCHEMA-001`, and `npx qfai doctor` warns
  when `qfai-docs.yml` is missing.
- **Mermaid syntax** is checked with Mermaid's own grammar under a headless DOM
  — the parse the renderer performs before it draws, with no browser and no
  rendering. A template block carrying `<placeholder>` tokens opts out with
  `<!-- mermaid-lint:ignore -->` on the line directly above its opening fence,
  or `{/* mermaid-lint:ignore */}` in an `.mdx` file. A diagram inside a
  comment is not checked.

Both lanes report the count they checked. With no matching documents, they
report zero rather than presenting an empty scan as coverage.

Record project-specific gate commands in the Standard commands section of
`<paths.contractsDir>/tech.md`. Set traceability globs in `qfai.config.yaml` to match
the test files that implement BF, AC and EX obligations.

Waiver policy.

- A waiver's `rule:` is the exact finding `code` in
  `.qfai/report/validate.json`.
- Use waivers only for `warning` / `info` findings (false positives).
- Waivers that target `error` findings are invalid and fail validation (`QFAI-WAIVER-002`).
- Expired waivers are reported as warnings (`QFAI-WAIVER-003`) and must be renewed or removed with evidence.
- Suppressed findings remain visible in reports as `suppressed=true`; waivers do not erase findings.

When upgrading a project with `.qfai/waivers.yml`, back up that file. Check the
current public finding codes and the release notes for confirmed removals or
renames. Update a `rule:` value only when the documented rename preserves the
finding's meaning and scope. Remove confirmed retired or inapplicable waivers,
keeping the backup and recording each removal's reason for the operator. Do not
rename whole code prefixes or automatically delete an unknown rule.

Rerun full validation and require zero errors. An unknown waiver rule produces
`QFAI-WAIVER-004` at `warning` and is not applied in that run; investigate it
against the current diagnostics and release notes.

Typical customizations.

- Add a `doctor` step before validate if you want to fail fast on path/glob/config issues.
- Publish `.qfai/report/validate.json`, `report.md`, and relevant `.qfai/report/run-*/` logs as CI artifacts.

### What a run costs

On a private repository with GitHub-hosted runners, cost follows the number of
jobs, not how long they run. Each job rounds up to a whole minute, a skipped job
costs nothing, and a workflow that starts several quick jobs on every event costs
more than one slow job. A closed pull request starts a run too, but every job in
it declines, so nothing is billed.

Jobs the shipped workflows start on each `opened`, `synchronize` and `reopened`
event of a pull request:

| Workflow            | Nothing to run                    | Lane runs                                           |
| ------------------- | --------------------------------- | --------------------------------------------------- |
| `qfai-validate.yml` | 1: `qfai validate`, both profiles | 1                                                   |
| `qfai-tests.yml`    | 1: `change detection`             | 2, plus one per selected lane (at most 5)           |
| `qfai-docs.yml`     | 1: `change scope`                 | 4: adds the `shape` and `mermaid` checks and `docs` |

When nothing is selected, `verdict` is skipped, and when nothing a document check
reads changed, `docs` is skipped. Each workflow then starts one job, and the
detection and scope jobs say in a notice annotation why. One pull request event
starts 3 jobs in all, and the most it can start is 12. On a push to the default
branch, `qfai-validate.yml` starts 1 job, `QFAI_CI_PUSH_POLICY=protected` brings the
other two workflows down to their idle counts, and `none` also skips the validate
job, which leaves `change detection` and `change scope`.

Four of those jobs install nothing and run no test: `change detection`, `verdict`,
`change scope` and `docs`. They take seconds, so each bills one minute.
They read `vars.QFAI_CI_LIGHT_RUNNER`, so the price of that minute is a choice.
On a private repository with GitHub-hosted runners, set it to `ubuntu-slim`:

```bash
gh variable set QFAI_CI_LIGHT_RUNNER --body ubuntu-slim
```

`ubuntu-slim` has 1 CPU and 5 GB of memory, runs unprivileged, limits a job to 15
minutes, and bills at a lower per-minute rate than `ubuntu-latest`; GitHub's
pricing page has the current figure. The light jobs run only Bash, Git and Node, all
of which it carries, and the workflows keep `ubuntu-latest` as the default, so this
is your variable to set. Do not point `QFAI_CI_RUNNER` at it: the jobs that install
dependencies, need Docker or can run past 15 minutes do not belong on it. A label
GitHub does not offer to your account leaves a job queued rather than failing it.

Each workflow file states its own counts in a "Jobs per pull request event" row of
its header table. `npx qfai doctor` reports the same counts for the workflows
installed in your repository, with the runner each job asks for. It is an `info`
finding and reads the files only. It reads none of your repository variables, so it
shows the variables a job falls back through and not the label they resolve to.

### Required checks and branch protection

Require these three checks, by exactly these names:

- From `qfai-tests.yml`: `verdict`
- From `qfai-docs.yml`: `qfai docs (document shape and Mermaid syntax)`
- From `qfai-validate.yml`: `qfai validate (full profile, fail on error)`

Each one fails when the work behind it fails. `verdict` and the `qfai docs` check
are skipped when nothing was selected or nothing a document check reads changed,
and GitHub counts a skipped job as satisfying a required check. The jobs behind
them are named by their matrix value, such as `qfai tests (unit)`, and a skipped
matrix job is reported under its unexpanded name, so a required check cannot name
them.

A check name is what branch protection matches. When you rename a job, or change
what it covers, change the required check in the same step. While the two differ
the required check is never reported, and every pull request is blocked. The
validate check above is the one to watch: on a pull request it covers the `full`
and `drift` profiles, and if you change the profiles you run, its name keeps
saying "full profile".

A job that an `if:` condition skips is reported as skipped, and that satisfies a
required check. A workflow that a workflow-level `paths` or `paths-ignore` filter
keeps from starting reports nothing, so its required check stays pending and the
pull request cannot merge. Put the decision in a job, and skip jobs. The shipped
`change detection` and `change scope` jobs do that. Do not put a `paths` filter on
a workflow with a required check.

The "Required check" row of each workflow's header table names the job to require.

### Checking workflow files

GitHub starts no job from a workflow file it cannot parse. The run shows as failed
with no jobs, on every push to every branch, and a change to the file does not show
up in its own pull request's checks, because the broken workflow never starts. A key
that appears twice in one mapping is enough, such as `env:` twice in one step after a
scripted edit, and many YAML loaders accept it without a word.

`npx qfai doctor` parses each `.yml` and `.yaml` file under `.github/workflows/` and
`.github/actions/` and warns with the file and the line. Run `actionlint` as well, and
run it after any scripted edit to a workflow. It also reports duplicate keys with line
numbers, and it checks expressions and job references that a YAML parser cannot. It
can be one step of a job you already run, such as a change-detection job, so it adds
no job.

### Skipped and todo tests

The stub gate is a static scan of the files that
`validation.traceability.testFileGlobs` selects. It blanks comments and string
literals first, then matches text patterns. The shipped workflow runs
`--fail-on error`, and every finding below is an error.

| What the scan finds                                                                                      | Finding         |
| -------------------------------------------------------------------------------------------------------- | --------------- |
| `it.todo`, `test.todo`, `describe.todo`                                                                  | `QFAI-TEST-001` |
| `it.skip`, `test.skip`, `describe.skip`, with a modifier before or after (`.skip.each`, `.concurrent`)   | `QFAI-TEST-003` |
| The other stacks' placeholders: `pytest.skip`, `t.Skip`, `@Disabled`, `@Ignore`, `#[ignore]`, `[Ignore]` | `QFAI-TEST-001` |

It cannot see a skip that is not a text pattern, and none of these is reported:

- a conditional skip: `describe.skipIf(...)`, `it.skipIf(...)` and `it.runIf(...)`
- a form that selects the skip at run time, such as
  `const suite = enabled ? describe : describe.skip`
- a skip called inside a running test, such as `ctx.skip()`
- a suite that returns early when the environment is missing, such as an unset
  database URL
- a test file that the globs do not select; with no globs set the scan reports
  `QFAI-TEST-002` and reads nothing

A suite skipped for a missing database therefore passes CI, and so does a suite
whose database failed to start. Only the test runner knows what was skipped in a
given run. Have it write a JSON report, and fail the job when a test that did not
run is missing from a list of named, allowed skips. Jest and Vitest write the same
shape: `jest --json --outputFile=test-report.json`, or
`vitest run --reporter=default --reporter=json --outputFile=test-report.json`.
Save this script as `scripts/check-skipped-tests.mjs`, and run the tests through
it in your `test:<layer>` script, such as
`"test:unit": "node scripts/check-skipped-tests.mjs vitest run --reporter=default --reporter=json --outputFile=test-report.json"`.
The shipped `qfai-tests.yml` then runs it unchanged:

```js
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const reportPath = "test-report.json";
const [command, ...args] = process.argv.slice(2);
if (command === undefined) {
  console.error("usage: node scripts/check-skipped-tests.mjs <test command> [args...]");
  process.exit(2);
}
const allowed = JSON.parse(readFileSync("allowed-skips.json", "utf8"));
// A report left by an earlier run would hide this run's skips.
rmSync(reportPath, { force: true });
// Each argument reaches the runner as given. Windows needs a shell to find a
// runner's .cmd shim, and cmd.exe splits an argument that holds a space.
const run = spawnSync(command, args, {
  shell: process.platform === "win32",
  stdio: "inherit",
});
if (!existsSync(reportPath)) {
  console.error(`${reportPath}: not written by this run of ${[command, ...args].join(" ")}`);
  process.exit(1);
}
const report = JSON.parse(readFileSync(reportPath, "utf8"));
let failed = run.status !== 0;
for (const file of report.testResults) {
  const name = path.relative(process.cwd(), file.name).split(path.sep).join("/");
  for (const test of file.assertionResults) {
    if (test.status === "passed" || test.status === "failed") continue;
    if (!(allowed[name] ?? []).includes(test.fullName)) {
      console.error(`${name}: "${test.fullName}" did not run and is not an allowed skip`);
      failed = true;
    }
  }
}
process.exit(failed ? 1 : 0);
```

`allowed-skips.json` maps a test file to the full names of the tests it may skip,
as the report's `fullName` spells them, such as
`{ "orders.test.ts": ["orders refunds a cancelled order"] }`. A count per
file would let one test's skip stand in for another's, so each skip is named.
Start from the skips you see today. The list should only ever shrink: a pull
request may remove a name, and adding one is a decision a reviewer makes on
purpose.

### Writing a change-scope gate for your own workflows

If you write a gate that skips your own heavy jobs on a small change, copy the
shape of the shipped `change detection` job: it falls back to running every lane
when the base commit is missing, the clone is shallow, the base is unreachable, the
diff fails, or a changed path is outside the set it knows. The rules that keep a
gate from skipping what it should have run:

- Decide from what the runners and tests read, not from directory names.
- Fail open. When the input is unknown, run everything: a skipped check claims the
  change is fine, and a check that runs costs only its minutes.
- Run the gate's own table of cases, sample paths with the decision each must
  get, before the gate. A pull request that changes the gate runs the checks that
  cover the gate.
- Keep job names fixed, so required checks stay satisfied.
- Decide in a job and skip jobs with `if:`. Never use a workflow-level `paths`
  filter, as the section above explains.

Three mistakes this prevents:

- **Excluding a directory the runner reads.** A gate treated all of
  `tests/integration/` as irrelevant to end-to-end tests, but the browser runner's
  configuration runs the `*.browser.spec.ts` files in it. A pull request that fixed
  one of them ran no end-to-end job and passed. Exclude only the files the runner
  does not read.
- **Trusting a general plan over the repository.** "A change to tests only can
  skip the production build" is wrong where the build type-checks the tests
  through the compiler's `include`. Read the configuration before you write the
  rule.
- **A gate that skips its own tests.** See the third rule above.

### Measuring Actions minutes

Cost on a private repository is hard to read from the outside. The billing
endpoint for an organization needs an admin scope and may answer with an error,
the timing endpoint for a single run reports `billable` as zero, and the detailed
usage report needs an admin. This method needs only read access to the repository:

1. List the runs of one pull request, by its head commit:
   `gh api --paginate "repos/OWNER/REPO/actions/runs?head_sha=SHA&per_page=100" --jq '.workflow_runs[].id'`
2. For each run, list its jobs:
   `gh api --paginate "repos/OWNER/REPO/actions/runs/RUN_ID/jobs?per_page=100" --jq '.jobs[] | [.name, .conclusion, .started_at, .completed_at] | @tsv'`
3. A job bills `max(1, ceil(seconds / 60))` minutes, where the seconds run from
   `started_at` to `completed_at`. A skipped job bills zero.
4. Compare pull requests by the same author and of the same kind of change, and
   compare jobs and runs as well as minutes. Pull requests that only changed CI
   settings are the case a change helps most, so they overstate the saving.
   Compare pull requests that changed source and tests.
5. Count the runs of a day with
   `gh api "repos/OWNER/REPO/actions/runs?created=YYYY-MM-DD&per_page=1" --jq .total_count`.
   It is one cheap call per day, and it shows days that stand out. It also follows
   the amount of development, so it cannot prove a reduction by itself.

A job that never started looks different from a job that failed: it has no steps,
an empty runner name and a duration of about two seconds. Its logs are not found,
which is not the logs having expired.

### Keeping QFAI itself up to date

A `qfai` bump is the one dependency update that is not finished when the version
number changes. The package writes an assistant tree into your repository —
skills and agents under `.qfai/assistant/**`, and the integration wrappers under
`.agents/`, `.claude/`, `.codex/` and `.github/` — and a new version of the
package does not refresh what a previous one already wrote. Only
`npx qfai init --force` does that.

Moving a project from the spec-pack layout to the story tree also requires
`/qfai-migration-v1-to-v2`. `init --force` refreshes shipped assets; the
migration skill moves project content and reports items that need a person.

The release notes of each version are the body of its GitHub Release, listed
at <https://github.com/aganesy/QFAI/releases>. Before you upgrade, read the
notes of every version after the one you have installed, up to and including
the target: each names the files that version retires and any change to the
exact version of a dependency the package pins, such as `@jackchuka/mdschema`.

To upgrade by hand:

1. Install the new version with your package manager, for example
   `npm i -D qfai@<version>`.
2. Move every edit you made to a shipped skill, step, agent or rule into
   `.qfai/assistant/skill.local/` or a rule overlay. The next step overwrites
   the shipped copies.
3. Run `npx qfai init --force`. It replaces the skills and steps an agent may
   be reading, so an agent upgrading the project reads them again from disk
   afterwards.
4. Delete the files listed as retired in the release notes of every version
   after the one you had installed, up to and including the new one, once
   nothing you keep reads them. Each version's notes name only the files that
   version retired, so a jump over several versions needs all of their notes.
5. `init --force` does not touch the workflows under `.github/workflows/`. For
   each one `npx qfai doctor` reports as differing, copy the packaged file over
   it, or list it under `workflow.acceptedDrift` with the digest doctor prints
   and a reason if you keep your own version.
6. Run `npx qfai doctor` and `npx qfai validate`, and fix what they report.
7. Commit the result in one change.
8. After the change is merged, every other checkout and worktree of the
   project runs its install once it pulls the change, for example `npm ci`.
   Until it does, its `node_modules` keeps the old qfai: every command warns
   with both versions, and `npx qfai validate`, `npx qfai sdd preflight`,
   `npx qfai report --run-validate` and `npx qfai workflow plan` stop.

An agent asked to upgrade `qfai` follows these steps as a dependency update.

Merging the bump on its own leaves the repository claiming a version whose
skills it does not have. If you use Renovate, QFAI publishes a preset that keeps
the two together:

```json
{
  "extends": ["config:recommended", "github>aganesy/QFAI//.github/renovate-presets/qfai"]
}
```

The preset automerges every dependency update except `qfai` itself once your
CI is green, and asks Renovate to run `qfai init --force` inside the update
branch so the regenerated tree is committed into the same pull request.

Whether that command may run is a Renovate **administrator** setting
(`allowedCommands`) that no config file can read: self-hosted Renovate can allow
it, and the hosted app does not by default. So the preset above fails closed — a
`qfai` bump is the one update it does **not** automerge, and the pull request
tells you whether the regenerated tree is already in the diff. Once the command
is allow-listed, extend
`github>aganesy/QFAI//.github/renovate-presets/qfai-self-hosted` instead, which
is the same preset with that hold removed.

Two things to know before turning it on:

- `--force` rewrites the generated integration READMEs and
  `.github/copilot-instructions.md` without asking. Keep local edits out of those
  files; the flag's table under [What you can do](#what-you-can-do-cli-commands)
  lists exactly which ones it owns.
- Automerge means your CI is the only gate. On GitHub, that requires branch
  protection to actually require a status check — with none required, a pull
  request merges before any lane starts.

Not using Renovate? The equivalent is to run `npx qfai init --force` in the same
commit that bumps the package, and to keep the two from being merged separately.

## Generated structure

`npx qfai init` generates these paths, among others, in your repository.

```text
.
├── .agents
│   ├── rules
│   │   └── <cross-AI rules>.md
│   └── skills
│       └── qfai-configure
│           └── SKILL.md
├── .github
│   └── workflows
│       ├── qfai-docs.yml
│       ├── qfai-tests.yml
│       └── qfai-validate.yml
├── .qfai
│   ├── assistant
│   │   ├── agent
│   │   │   └── <role>.md
│   │   ├── prompt
│   │   ├── rule
│   │   │   ├── constitution.md
│   │   │   └── test-layers.md
│   │   ├── skill
│   │   │   ├── qfai-migration-v1-to-v2
│   │   │   │   └── SKILL.md
│   │   │   └── <other QFAI skills>
│   │   └── step
│   │       └── <step>
│   │           └── STEP.md
│   ├── spec
│   │   ├── 01_policy
│   │   │   ├── objective.md
│   │   │   └── <other policy files>
│   │   ├── 02_business-flow
│   │   │   └── business-flows.md
│   │   ├── 03_contract
│   │   │   ├── contracts.md
│   │   │   └── tech.md
│   │   ├── decisions.md
│   │   └── open-questions.md
│   └── waivers.yml
├── AGENTS.md
└── qfai.config.yaml
```

`qfai init` writes policy templates and the flow and contract indexes with
no item rows. It creates no `business-flow-NNNN/` or
`user-story-NNNN-NNNN/` instance, so a fresh tree has no BF, AC or EX test
obligation. Skills create instances and evidence when real work exists.

It writes no `README.md` either, anywhere. Guidance about an artifact lives with
the skill that writes that artifact, under `references/` and `templates/` in
`.qfai/assistant/skill/**`, which is where a reader looking for it goes and
where it stays current across upgrades. A README beside the artifacts is a
second copy that nothing refreshes. A release that finds the one earlier
versions wrote at the root of the assistant tree removes it, and leaves a README
a project wrote for itself alone.

Integration wrappers are also generated for immediate use:

- Agents/Codex VS Code: `.agents/skills/**`
- Claude Code: `.claude/skills/**`, `.claude/agents/**`
- GitHub Copilot: `.github/skills/**`, `.github/agents/**`
- Codex: `.codex/skills/**`, `.codex/agents/**`

## Agent integrations

`npx qfai init` installs canonical skills under `.qfai/assistant/skill/**` (SSOT)
and generates thin wrapper assets for Agents/Codex VS Code / Copilot / Claude Code / Codex.
Each card under `.qfai/assistant/agent/**` defines its role in YAML frontmatter.
Claude Code and GitHub Copilot use compatible fields, while Codex consumes
`.codex/agents/*.toml` profiles generated from that same card.
The `.claude` / `.github` agent wrappers are symlinks and follow the canonical document
automatically; the Codex profiles are generated files, so rerun `npx qfai init --force`
to refresh them (and any other wrapper asset that has drifted).

### Supported hosts

A host is declared supported for quality-gated automation once its adapter test passes and its routing eval is recorded for this release.
No host is declared supported in this release.

### Cross-AI rules and the writing reminder

`npx qfai init` seeds `.agents/rules/**`, the rule set every AI coding agent in
the project shares, and points `AGENTS.md` at it, with a line for each rule that says when
to read it. Claude Code reads `AGENTS.md` when the project has no `CLAUDE.md` (Claude Code
2.1.277 or later). One of those
rules, `documentation-clarity.md`, sets the writing standard for pull requests,
issues, code comments and Markdown: no project-local identifiers, no account of
how the work went, cut to what a reader outside the team can follow.

Claude Code is reminded of it at the two moments it matters, through hooks in
`.claude/settings.json`:

| Moment                                                           | Hook        |
| ---------------------------------------------------------------- | ----------- |
| Posting a pull request, issue or review through the GitHub tools | PreToolUse  |
| Writing or editing a Markdown file                               | PostToolUse |

A project without a settings file receives the whole shipped one. A project that
already has settings keeps them: missing hook groups are added after whatever is
already there, and a second run adds nothing. A settings file that is not
readable JSON is left untouched and reported.

Each hook runs `node` directly, with no shell and no network, and prints one
message from `.agents/rules/reminders.json`. A missing or unreadable message
file prints nothing. `qfai init` refreshes that file wherever the project has
not edited it, so a new release's wording reaches an existing project without
changing `.claude/settings.json`. Remove the entries from that file and from
`.codex/hooks.json` to turn the reminder off; the rule still applies.
The free-text entry reminder prints in full on a session's first prompt and in one line
on every later prompt. Every other rule reminder prints at most once per session. Both
are counted per `session_id` in the operating system's temporary directory, and there is
no setting to change that.

Codex gets the same reminders from `.codex/hooks.json` once you trust the
project's hooks with `/hooks`. Each is one command line that runs the same under
`sh`, `cmd.exe` and PowerShell, and finds `.agents/rules/reminders.json` by
looking upward from where Codex runs it, as far as the repository root. There,
writing a Markdown file is a patch that adds or changes a `.md` file. The file
also carries the other tool-time reminders Claude Code runs, except the one
before leaving plan mode: Codex has no tool call for that.

A hook group an earlier release wrote, still exactly as written, is replaced by
this release's group on the next `qfai init`. A group the project edited is
kept, and the run names it. To update one by hand, run
`npx qfai init --dir <scratch-dir>` in an unused scratch directory and compare
its `.claude/settings.json` with your project's file, group by group.

## License

MIT
