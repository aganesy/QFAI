# Code Review Policy

## Always Flag

The following categories must ALWAYS be reported as inline PR comments,
regardless of confidence level or severity.
Do not suppress any actionable finding.

Await or return every promise. `.agents/rules/minimal-implementation.md`
§ 2 governs consuming callers, kept failures and callback boundaries.

- Style and formatting inconsistencies
- Naming improvements (variables, functions, types, files)
- Minor readability improvements
- Redundant or dead code
- Missing or incomplete comments/documentation
- Import ordering or unused imports
- Potential typos in strings, comments, or identifiers
- Minor performance improvements
- Simplification opportunities (see **Findings about excess** below for the shape)
- Inconsistency with existing codebase patterns
- A promise neither awaited nor returned
- Failure handling missing where `.agents/rules/minimal-implementation.md` § 2 requires it
- Incomplete error messages
- Type safety improvements (e.g., unnecessary `as` assertions)
- Test coverage gaps (missing edge cases, incomplete assertions)
- Code written only to pass a test: a value hard-coded to the test's inputs,
  a branch written only for the test, or a wrong test or infeasible task worked
  around instead of raised as a specification change
  (`.qfai/assistant/rule/test-layers.md#a-passing-test-is-not-the-solution`)
- TODO/FIXME/HACK comments without tracking references
- Traceability gaps (ID collisions, unregistered references, spec-to-code drift)
- References against the one-way rule: a BR citing anything but EX, a contract citing another contract's BR, or a contract naming an implementation file
- Regex or pattern contract mismatches between test and production code
- Cross-file reference errors (broken paths, wrong anchors)
- Distributed surface leaks (internal spec IDs, internal version markers, schemaVersion fields appearing under paths listed in `packages/qfai/package.json#files`; see `.agents/rules/distributed-surface.md`)

## Findings about excess

A finding about excess is one line: **where it is, what to cut, and what
replaces it**. The tags cover code, controls, settings and explanatory copy.

| Tag      | Means                                                                                 | What replaces it                            |
| -------- | ------------------------------------------------------------------------------------- | ------------------------------------------- |
| `delete` | Unneeded code, controls, settings or explanatory sentences; duplicated implementation | Nothing, or code already present            |
| `stdlib` | A hand-rolled implementation of a standard-library function                           | Name the function                           |
| `native` | Custom code or controls duplicating a platform feature                                | Name the built-in feature                   |
| `yagni`  | A speculative abstraction, control or setting without a current requirement           | Remove it, or inline the kept behavior      |
| `shrink` | The same behavior or meaning with less code or clearer, shorter copy                  | Show the smaller implementation or sentence |

Code tags read against `.agents/rules/minimal-implementation.md`. For controls,
settings and copy, use `.agents/rules/interface-clarity.md`. Every cut preserves
the safety floor in the implementation rule § 2. Neither rule is restated here.

A finding that names no replacement is not actionable: the author cannot act on
it and the reviewer cannot be held to it. "This might be more complex than
necessary, have you considered whether all of this is needed" says neither what
to cut nor what would stand in its place.

Applies to findings about excess only. Correctness, security and performance
keep the shape the rest of this document describes.

## A pull request that adds a rule, skill or gate

It records three things in its description:

1. **The one-line form**: the proposal reduced to a single line that still
   carries its operative clause.
2. **What it adds beyond that line.**
3. **The safety-floor items it touches**, from
   `.agents/rules/minimal-implementation.md` § 2.

Where the proposal adds nothing beyond the line, the line is what ships. Where a
comparable requirement has already been run, the description cites that run's
review round-trips and change size.

This binds changes to this repository, not what an adopter builds with it.

## What a change made unnecessary

Every pull request lists, in its description, what the change made unnecessary,
and says why anything on the list was kept. An empty list is a complete answer:
it is written as "nothing", not left out.

## Merging a pull request

A pull request is merged, with a merge commit, when all of these hold on its
current head:

1. Every CI check succeeded or was skipped.
2. No review thread is unresolved.
3. The Codex review of that head is complete and holds no P0 or P1 finding.

Do not turn on GitHub auto-merge for a pull request under this rule. Auto-merge
merges as soon as the required checks pass, which can be before the Codex review
of the head finishes, and no required check reads that review. Merge by hand
once the three conditions hold.

Where Codex has posted no review of the head, an independent read-only reviewer
reviews it instead, and the pull request merges when that review holds no P0 or
P1 finding. Dependency updates that Renovate merges follow
`.github/renovate.json5`.

A P0 or P1 finding from either review is fixed on the pull request before it
merges. A finding of P2 or lower does not hold the merge and does not start
another fix-and-review round on the pull request: answer it, resolve its
thread where it has one, and file all such findings of the pull request
together as one follow-up issue. Under § Severity Prefixes, `[BLOCKER]` and
`[MAJOR]` count as P0 or P1, and `[MINOR]` and below as P2 or lower. A stage
review that ran inside a run `qfai-run` follows does not replace the Codex review or
the independent review.

## Severity Prefixes

Use the following severity prefixes on every comment:

- [BLOCKER] — Must fix before merge
- [MAJOR] — Should fix before merge
- [MINOR] — Should fix, can be deferred
- [NIT] — Stylistic or minor improvement
- [FYI] — Informational, no action required

YOU MUST post ALL findings including [NIT] and [FYI] as inline PR comments.
Do not suppress low-severity findings.
Every actionable observation should appear as a review comment on the relevant line.

## Skip

(No categories are skipped.)

## Review Language

- Default: Japanese
- Follow `Review Language:` header in PR description if present
