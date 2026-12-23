/**
 * A plan file as the core loads it: the forms a stage and a step may take, and each cause a file
 * that is not a plan is refused with.
 */
import { expect, it } from "vitest";

import { parsePlan } from "../../../src/core/workflow/planFormat.js";
import type { WorkType } from "../../../src/core/workflow/types.js";

// A plan file's content, with `changes` laid over a plan that loads. JSON is YAML.
function planText(changes: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: "fix",
    summary: "Repair behaviour.",
    stages: [
      { id: "diagnose", done: "The cause is stated.", steps: ["implement-diagnose"] },
      { id: "verify", done: "Every gate passed.", steps: ["verify-commit"] },
    ],
    ...changes,
  });
}

// A plan whose one stage is `stage` laid over a stage that loads.
function withStage(stage: Record<string, unknown>): string {
  return planText({
    stages: [{ id: "edit", done: "The edit is made.", steps: ["maintain-edit"], ...stage }],
  });
}

// Each refusal of the text as `reason:subject`, read as the plan of `expected`.
function refusals(text: string, expected: WorkType = "fix"): string[] {
  const load = parsePlan(text, expected);
  return load.ok ? [] : load.refusals.map((each) => `${each.reason}:${each.subject}`);
}

// QFAI:AC-0001-0218-02
// QFAI:AC-0001-0218-06
// QFAI:EX-0001-0218-02
// QFAI:EX-0001-0218-08
it("A plan file loads with each step form, the review and the release point it declares", () => {
  const text = planText({
    type: "release",
    stages: [
      {
        id: "prepare",
        done: "The content is ready.",
        review: "code",
        steps: [
          "verify-qfai-gate",
          { step: "verify-change-note", passThrough: true },
          { step: "verify-release-notes", when: "The release needs notes" },
        ],
      },
      { id: "release", done: "The operation ran.", steps: ["triage-operate"] },
    ],
    releasePoint: "release",
  });

  expect(parsePlan(text, "release")).toEqual({
    ok: true,
    plan: {
      type: "release",
      summary: "Repair behaviour.",
      stages: [
        {
          id: "prepare",
          done: "The content is ready.",
          review: "code",
          steps: [
            { name: "verify-qfai-gate" },
            { name: "verify-change-note", passThrough: true },
            { name: "verify-release-notes", when: "The release needs notes" },
          ],
        },
        { id: "release", done: "The operation ran.", steps: [{ name: "triage-operate" }] },
      ],
      releasePoint: "release",
    },
  });
});

// QFAI:AC-0001-0218-01
// QFAI:AC-0001-0218-02
// QFAI:AC-0001-0218-04
// QFAI:AC-0001-0218-05
// QFAI:AC-0001-0218-06
// QFAI:EX-0001-0218-01
// QFAI:EX-0001-0218-02
// QFAI:EX-0001-0218-05
// QFAI:EX-0001-0218-06
// QFAI:EX-0001-0218-08
it.each<[string, string, string[]]>([
  ["text that is not YAML", "type: [unclosed", ["unreadable:fix"]],
  ["a list in place of a mapping", "- fix\n", ["not-mapping:fix"]],
  ["a key the plan does not declare", planText({ family: "fix" }), ["unknown-key:family"]],
  ["a key a stage does not declare", withStage({ kind: "implement" }), ["unknown-key:kind"]],
  [
    "a key a step does not declare",
    withStage({ steps: [{ step: "implement-diagnose", passThrough: true, mode: "read-only" }] }),
    ["unknown-key:mode"],
  ],
  ["the type of another plan", planText({ type: "change" }), ["type-name:type"]],
  ["a type that is no work type", planText({ type: "sweep" }), ["type-name:type"]],
  ["no summary", planText({ summary: " " }), ["shape:summary"]],
  ["no stage", planText({ stages: [] }), ["shape:stages"]],
  ["a stage with no ID", withStage({ id: "" }), ["shape:stages[0]"]],
  ["a stage that does not say when it is done", withStage({ done: "" }), ["shape:edit.done"]],
  ["a review that is neither kind", withStage({ review: "design" }), ["shape:edit.review"]],
  ["a stage with no step", withStage({ steps: [] }), ["shape:edit.steps"]],
  ["a step mapping that names no step", withStage({ steps: [{ when: "Always" }] }), ["shape:edit"]],
  [
    "a step both pass-through and conditional",
    withStage({ steps: [{ step: "implement-tdd", passThrough: true, when: "Code changes" }] }),
    ["shape:implement-tdd"],
  ],
  [
    "a step mapping that says neither",
    withStage({ steps: [{ step: "implement-tdd" }] }),
    ["shape:implement-tdd"],
  ],
  [
    "a pass-through mark that is not true",
    withStage({ steps: [{ step: "implement-tdd", passThrough: false }] }),
    ["shape:implement-tdd"],
  ],
  [
    "an empty condition",
    withStage({ steps: [{ step: "implement-tdd", when: "" }] }),
    ["shape:implement-tdd"],
  ],
  ["the seam step by name", withStage({ steps: ["implement-seam"] }), ["seam:edit"]],
  [
    "the seam step in a mapping",
    withStage({ steps: [{ step: "implement-seam", passThrough: true }] }),
    ["seam:edit"],
  ],
  [
    "a release point that names no stage",
    planText({ releasePoint: "publish" }),
    ["point:releasePoint"],
  ],
  [
    "two stages with one ID",
    planText({
      stages: [
        { id: "edit", done: "The edit is made.", steps: ["maintain-edit"] },
        { id: "edit", done: "The edit is checked.", steps: ["verify-commit"] },
      ],
    }),
    ["shape:edit"],
  ],
])("A plan file with %s is refused", (_title, text, expected) => {
  expect(refusals(text)).toEqual(expected);
});

// BR-CLI-0020-0016
it("A plan file with several faults reports each, under the type it was read as", () => {
  const text = planText({ family: "fix", summary: "", releasePoint: "publish" });

  expect(parsePlan(text, "fix")).toEqual({
    ok: false,
    refusals: [
      { type: "fix", reason: "unknown-key", subject: "family" },
      { type: "fix", reason: "shape", subject: "summary" },
      { type: "fix", reason: "point", subject: "releasePoint" },
    ],
  });
});
