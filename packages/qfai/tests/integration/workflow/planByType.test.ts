/**
 * `npx qfai workflow plan --type <type>`, run by the built CLI: the plan of each work type, and
 * each refusal with its exit code. Every invocation but help and version prints one JSON document.
 */
import { rm } from "node:fs/promises";
import path from "node:path";

import { afterEach, expect, it } from "vitest";

import { resolveToolVersion } from "../../../src/core/version.js";
import { field, listTree, minimalProject, removeProjects, workflow } from "./workflowProject.js";

afterEach(removeProjects);

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

// A step as its name, marked `°` when pass-through and `?` when conditional.
function shownStep(step: unknown): string {
  const mark = field(step, "passThrough") === true ? "°" : "";
  return `${String(field(step, "name"))}${mark}${field(step, "when") === undefined ? "" : "?"}`;
}

// Each stage of a printed plan as `id[steps]{review}`, in plan order.
function shownStages(json: unknown): string[] {
  return list(field(json, "stages")).map((stage) => {
    const review = field(stage, "review");
    const steps = list(field(stage, "steps")).map(shownStep).join(" ");
    return `${String(field(stage, "id"))}[${steps}]${review === undefined ? "" : `{${String(review)}}`}`;
  });
}

const NOTE = "note[verify-change-note°]{code}";
const GATES = "verify[verify-qfai-gate verify-repo-gate verify-commit]";

// The stages each work type's plan holds, and the stage its release waits before.
const PLANS: [string, string[], string | null][] = [
  [
    "fix",
    [
      "diagnose[triage-security-intake? triage-request-info? implement-stress-harness? implement-oracle-parity? implement-benchmark? implement-bisect? implement-diagnose]",
      "spec[sdd-story? sdd-contract?]{spec}",
      "implement[implement-revert? implement-regression-fix? implement-tdd° implement-benchmark? verify-repeat-run? verify-advisory?]",
      NOTE,
      GATES,
      "confirm[verify-external?]",
    ],
    null,
  ],
  [
    "change",
    [
      "spec[implement-diagnose? common-domain-language° sdd-triage sdd-flow° sdd-story° sdd-contract° common-design-md° sdd-cycle°]{spec}",
      "prototype[prototyping-grill? prototyping-preflight? prototyping-loop? prototyping-handoff?]",
      "implement[implement-retire? implement-refactor? implement-settled-edit? implement-scaffold° implement-tdd° implement-sweep? maintain-edit°]",
      NOTE,
      GATES,
    ],
    null,
  ],
  [
    "upkeep",
    [
      "edit[implement-diagnose? implement-quarantine? implement-test-fix? verify-repeat-run? implement-dep-bump? implement-tooling? implement-refactor? implement-credentials? implement-acceptance? implement-procedure? maintain-edit?]",
      NOTE,
      GATES,
    ],
    null,
  ],
  [
    "decide",
    [
      "discussion[discussion-research common-domain-language° discussion-interview triage-decompose?]",
      "close[triage-close]",
    ],
    null,
  ],
  [
    "release",
    [
      "prepare[implement-backport? verify-release-notes? verify-change-note°]{code}",
      GATES,
      "release[triage-operate? triage-handoff?]",
    ],
    "release",
  ],
];

// QFAI:AC-0001-0003-02
// QFAI:AC-0001-0209-01
// QFAI:AC-0001-0214-05
// QFAI:AC-0001-0218-03
// QFAI:AC-0001-0220-02
// QFAI:AC-0001-0222-01
// QFAI:AC-0001-0226-01
// QFAI:EX-0001-0003-02
// QFAI:EX-0001-0188-08
// QFAI:EX-0001-0209-01
// QFAI:EX-0001-0218-03
// QFAI:EX-0001-0220-08
// QFAI:EX-0001-0220-15
// QFAI:EX-0001-0220-22
// QFAI:EX-0001-0220-33
// QFAI:EX-0001-0220-56
// QFAI:EX-0001-0222-01
it.each(PLANS)("--type %s prints that type's plan", async (type, stages, releasePoint) => {
  const planned = workflow(await minimalProject(), ["plan", "--type", type]);
  const summary = field(planned.json, "summary");
  const undone = list(field(planned.json, "stages")).filter((stage) => {
    const done = field(stage, "done");
    return typeof done !== "string" || done.trim() === "";
  });

  expect({
    status: planned.status,
    ok: field(planned.json, "ok"),
    type: field(planned.json, "type"),
    summarised: typeof summary === "string" && summary.trim() !== "",
    stepPath: field(planned.json, "stepPath"),
    stages: shownStages(planned.json),
    undone,
    releasePoint: field(planned.json, "releasePoint"),
  }).toEqual({
    status: 0,
    ok: true,
    type,
    summarised: true,
    stepPath: ".qfai/assistant/step/<name>/STEP.md",
    stages,
    undone: [],
    releasePoint,
  });
});

// QFAI:EX-0001-0209-01
// QFAI:EX-0001-0209-09
it("A step carries its name alone, a pass-through mark, or the condition it runs under", async () => {
  const planned = workflow(await minimalProject(), ["plan", "--type", "fix"]);
  const diagnose = list(field(planned.json, "stages.0.steps"));
  const implement = list(field(planned.json, "stages.2.steps"));

  expect([diagnose.at(-1), implement[2], diagnose[4]]).toEqual([
    { name: "implement-diagnose" },
    { name: "implement-tdd", passThrough: true },
    { name: "implement-benchmark", when: "The defect is slowness; it records the baseline" },
  ]);
});

// The condition of each conditional step of a printed plan, keyed `stage/step`.
function conditions(json: unknown): Record<string, unknown> {
  return Object.fromEntries(
    list(field(json, "stages")).flatMap((stage) =>
      list(field(stage, "steps"))
        .filter((step) => field(step, "when") !== undefined)
        .map((step) => [
          `${String(field(stage, "id"))}/${String(field(step, "name"))}`,
          field(step, "when"),
        ]),
    ),
  );
}

const SCREEN = "The change adds or reshapes a screen";

// Conditions a session judges for the request, by work type.
const CONDITIONS: [string, Record<string, string>][] = [
  [
    "fix",
    {
      "diagnose/implement-stress-harness": "The failure is intermittent",
      "diagnose/implement-benchmark": "The defect is slowness; it records the baseline",
      "implement/implement-regression-fix": "An existing correct test catches the regression",
      "implement/implement-benchmark": "A baseline was recorded; it measures the result against it",
    },
  ],
  [
    "change",
    {
      "spec/implement-diagnose": "Surfaces disagree and which one is right is not yet known",
      "prototype/prototyping-grill": SCREEN,
      "prototype/prototyping-preflight": SCREEN,
      "prototype/prototyping-loop": SCREEN,
      "prototype/prototyping-handoff": SCREEN,
    },
  ],
  [
    "upkeep",
    {
      "edit/implement-test-fix": "A test is defective",
      "edit/implement-credentials": "Acceptance tests need a signed-in actor",
      "edit/implement-acceptance": "Empty acceptance tests get their bodies",
      "edit/implement-procedure": "An operational procedure is written",
      "edit/maintain-edit":
        "Wording, a comment or document prose changes, or merge conflicts are resolved",
    },
  ],
  ["decide", { "discussion/triage-decompose": "The outcome splits the work into child requests" }],
  [
    "release",
    {
      "prepare/verify-release-notes": "The release needs notes",
      "release/triage-operate": "The user delegated the release operation to the session",
      "release/triage-handoff": "Only a person can run the operation",
    },
  ],
];

// QFAI:AC-0001-0186-02
// QFAI:AC-0001-0187-01
// QFAI:EX-0001-0186-03
// QFAI:EX-0001-0187-01
// QFAI:EX-0001-0187-06
// QFAI:EX-0001-0191-01
// QFAI:EX-0001-0209-02
// QFAI:EX-0001-0209-09
// QFAI:EX-0001-0209-10
// QFAI:EX-0001-0214-07
// QFAI:EX-0001-0224-43
// QFAI:EX-0001-0226-01
it.each(CONDITIONS)(
  "A conditional step of the %s plan states the condition it runs under",
  async (type, expected) => {
    const planned = workflow(await minimalProject(), ["plan", "--type", type]);

    expect(conditions(planned.json)).toMatchObject(expected);
  },
);

// QFAI:EX-0001-0222-02
it("Planning creates, changes and removes no file", async () => {
  const root = await minimalProject();
  const before = await listTree(root);
  const planned = workflow(root, ["plan", "--type", "fix"]);

  expect([planned.status, await listTree(root)]).toEqual([0, before]);
});

// QFAI:AC-0001-0222-04
// QFAI:EX-0001-0222-06
it("A type that names no work type is refused, naming it and the five types", async () => {
  const refused = workflow(await minimalProject(), ["plan", "--type", "sweep"]);

  expect([refused.status, refused.json]).toEqual([
    2,
    {
      ok: false,
      message: "No work type has that name, so name one of fix, change, upkeep, decide, release.",
      reasons: [{ reason: "unknown-type", subject: "sweep" }],
    },
  ]);
});

const NOT_THE_FORM =
  "The command line is not `workflow plan --type <type>`, so run it with --help to see the form.";

// QFAI:EX-0001-0222-08
it.each<[string, string[], string]>([
  ["no --type", ["plan"], "--type"],
  ["--type given twice", ["plan", "--type", "fix", "--type", "change"], "--type"],
  ["--type without a value", ["plan", "--type"], "--type"],
  ["--type with an empty value", ["plan", "--type", ""], "--type"],
  ["another option with an empty value", ["plan", "--type", "fix", "--root", ""], "--root"],
  ["a flag of another command", ["plan", "--type", "fix", "--in", "request.json"], "--in"],
  ["an unknown flag", ["plan", "--type", "fix", "--sideways"], "--sideways"],
  ["a stray token after plan", ["plan", "typo", "--type", "fix"], "typo"],
  ["no operation", [], "operation"],
])("A command line with %s is refused as invalid input", async (_title, args, subject) => {
  const refused = workflow(await minimalProject(), args);

  expect([refused.status, refused.json]).toEqual([
    2,
    { ok: false, message: NOT_THE_FORM, reasons: [{ reason: "invalid-input", subject }] },
  ]);
});

// QFAI:EX-0001-0222-07
it("An operation other than plan is refused, naming it", async () => {
  const refused = workflow(await minimalProject(), ["go", "--type", "fix"]);

  expect([refused.status, field(refused.json, "ok"), field(refused.json, "reasons")]).toEqual([
    2,
    false,
    [{ reason: "invalid-input", subject: "go" }],
  ]);
});

// QFAI:AC-0001-0210-05
// QFAI:AC-0001-0218-01
// QFAI:EX-0001-0210-08
// QFAI:EX-0001-0218-01
it("A project whose sdd-story step is not installed is refused with the step and the plan file named", async () => {
  const root = await minimalProject();
  await rm(path.join(root, ".qfai", "assistant", "step", "sdd-story"), { recursive: true });
  const before = await listTree(root);
  const refused = workflow(root, ["plan", "--type", "change"]);
  // The decide plan names no step that is missing, so it still loads.
  const other = workflow(root, ["plan", "--type", "decide"]);

  expect({
    status: [refused.status, other.status],
    ok: field(refused.json, "ok"),
    reasons: field(refused.json, "reasons"),
    unchanged: JSON.stringify(await listTree(root)) === JSON.stringify(before),
  }).toEqual({
    status: [1, 0],
    ok: false,
    reasons: [
      { reason: "plan-invalid", subject: "sdd-story", file: "change.yml", cause: "step-missing" },
    ],
    unchanged: true,
  });
});

// BR-CLI-0015-0004
it("Help, long or short, prints the operation and the work types as text", async () => {
  const root = await minimalProject();
  const runs = ["--help", "-h"].map((flag) => workflow(root, [flag]));
  const shown = [
    0,
    undefined,
    "plan --type <type>   Print the stages and steps of a work type\n" +
      "                     Types: fix, change, upkeep, decide, release",
  ];

  expect(runs.map((help) => [help.status, help.json, help.stdout.trimEnd()])).toEqual([
    shown,
    shown,
  ]);
});

// BR-CLI-0015-0004
it("The version, long or short, prints the installed version as text", async () => {
  const root = await minimalProject();
  const packageVersion = await resolveToolVersion();
  const runs = ["--version", "-V"].map((flag) => workflow(root, [flag]));

  expect(runs.map((version) => [version.status, version.stdout.trim()])).toEqual([
    [0, packageVersion],
    [0, packageVersion],
  ]);
});
