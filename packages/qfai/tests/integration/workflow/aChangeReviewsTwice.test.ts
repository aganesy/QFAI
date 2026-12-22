// QFAI:AC-0001-0225-01
// QFAI:AC-0001-0225-02
// QFAI:AC-0001-0225-03
// QFAI:AC-0001-0225-04
// QFAI:AC-0001-0225-05
// QFAI:AC-0001-0225-06
// QFAI:AC-0001-0225-07
/**
 * The reviews a work type's plan declares: a change, and a fix that changes a story or a contract,
 * reviews the specification once and the whole diff once, any other fix and an upkeep only the diff, a release its prepared content, and the verify
 * stage and a decision nothing. Each review takes one reviewer for its kind, a specialist only for
 * a changed contract or screen, and none for a conflict-only merge or a code review of a small
 * literal-only change.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import type { WorkflowPlanFile } from "../../../src/core/workflow/planFormat.js";
import { loadBuiltInPlans } from "../../helpers/builtInPlans.js";

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

// Each review a plan declares, as `stage:review`, in plan order.
function reviews(plan: WorkflowPlanFile | undefined): string[] {
  return (plan?.stages ?? []).flatMap((stage) =>
    stage.review ? [`${stage.id}:${stage.review}`] : [],
  );
}

async function planOf(type: string): Promise<WorkflowPlanFile | undefined> {
  return (await loadBuiltInPlans()).find((plan) => plan.type === type);
}

// QFAI:EX-0001-0225-01
// QFAI:EX-0001-0225-02
// QFAI:EX-0001-0225-04
it("A change and a fix review the specification where it changes, and the diff; an upkeep only the diff", async () => {
  expect({
    change: reviews(await planOf("change")),
    fix: reviews(await planOf("fix")),
    upkeep: reviews(await planOf("upkeep")),
    release: reviews(await planOf("release")),
  }).toEqual({
    change: ["spec:spec", "note:code"],
    fix: ["spec:spec", "note:code"],
    upkeep: ["note:code"],
    release: ["prepare:code"],
  });
});

// QFAI:EX-0001-0225-03
it("A fix that changes no story or contract gets no specification review, only the code review after note", async () => {
  const step = await readFile(
    path.join(PACKAGE_ROOT, "assets/init/.qfai/assistant/step/common-review-cycle/STEP.md"),
    "utf8",
  );
  const text = step.replace(/\s+/g, " ");

  expect({
    specSteps: (await planOf("fix"))?.stages
      .find((stage) => stage.review === "spec")
      ?.steps.map((each) => [each.name, each.when !== undefined]),
    specOnlyOnChange: text.includes(
      "the specification review when the stage changed a story-tree or contract file",
    ),
    codeReviewer: text.includes("`implementation-reviewer` for the code review of the whole diff"),
  }).toEqual({
    specSteps: [
      ["sdd-story", true],
      ["sdd-contract", true],
    ],
    specOnlyOnChange: true,
    codeReviewer: true,
  });
});

// QFAI:EX-0001-0225-05
it("The verify stage of every plan, and the plan ending at triage-close, hold no review", async () => {
  const plans = await loadBuiltInPlans();
  const reviewed = plans.flatMap((plan) =>
    plan.stages
      .filter(
        (stage) => stage.review && stage.steps.some((step) => step.name === "verify-repo-gate"),
      )
      .map((stage) => `${plan.type}:${stage.id}`),
  );
  const closing = plans.filter((plan) =>
    plan.stages.at(-1)?.steps.some((step) => step.name === "triage-close"),
  );

  expect({
    reviewed,
    closing: closing.map((plan) => plan.type),
    closingReviews: closing.flatMap(reviews),
  }).toEqual({ reviewed: [], closing: ["decide"], closingReviews: [] });
});

const flat = (text: string): string => text.replace(/\s+/g, " ").trim();

async function shipped(relative: string): Promise<string> {
  return readFile(path.join(PACKAGE_ROOT, "assets/init/.qfai/assistant", relative), "utf8");
}

const roles = (text: string): string[] => text.match(/`[a-z-]+-reviewer`/g) ?? [];

// The review step's reviewer set: the sentence before its list, each list item, and the paragraph after it.
async function reviewerSet(): Promise<{ intro: string; items: string[]; after: string }> {
  const step = await shipped("step/common-review-cycle/STEP.md");
  const block = /- \*\*The reviewer set\.\*\*([\s\S]*?)\n- \*\*/.exec(step)?.[1] ?? "";
  const [list = "", ...rest] = block.split(/\n\s*\n/);
  const [intro = "", ...items] = list.split(/\n {2}- /);
  return { intro: flat(intro), items: items.map(flat), after: flat(rest.join(" ")) };
}

// Step 5 of the entry skill, which names the reviewer of each kind.
async function runReviewStep(): Promise<string> {
  const skill = await shipped("skill/qfai-run/SKILL.md");
  return flat(/\n5\. \*\*Review\.\*\*([\s\S]*?)\n6\. /.exec(skill)?.[1] ?? "");
}

// QFAI:EX-0001-0225-01
// QFAI:EX-0001-0225-14
// QFAI:EX-0001-0225-15
it("Each review takes one reviewer for its kind, the architect only for an unread contract change, and no one else", async () => {
  const { intro, items } = await reviewerSet();

  expect(intro).toBe(
    "In a workflow run, each review takes exactly these reviewers, each once in that review, with no threshold to judge:",
  );
  expect(items.map((item) => roles(item).join(" "))).toEqual([
    "`requirements-reviewer` `implementation-reviewer`",
    "`architecture-reviewer`",
    "`product-surface-reviewer`",
    "",
  ]);
  expect(items[0]).toBe(
    "one reviewer for its kind: `requirements-reviewer` for the specification review, `implementation-reviewer` for the code review of the whole diff;",
  );
  expect(items[1]).toBe(
    "`architecture-reviewer` too, only when the target holds a contract change no earlier review of the run read;",
  );
  expect(items[3]).toBe("no other reviewer. A stage the plan marks with no review gets none.");
  expect(flat(await shipped("step/common-review-cycle/STEP.md"))).toContain(
    "re-review. No other reviewer is rerun.",
  );
  const evidence = flat(await shipped("skill/qfai-implement/references/ui-affecting.md"));
  expect(evidence).toContain(
    "A fix made for a finding of that review refreshes the capture it changes, and a fix that changes behaviour gets its one focused re-review",
  );
  expect(evidence).not.toContain("is not reviewed again");
  expect(evidence).not.toContain("refresh the capture and review");
  expect(reviews(await planOf("change"))).toEqual(["spec:spec", "note:code"]);
  expect(reviews(await planOf("fix"))).toEqual(["spec:spec", "note:code"]);
});

// QFAI:EX-0001-0225-06
// QFAI:EX-0001-0225-12
it("The surface reviewer joins only a review that reads a changed screen, not every review on a UI flow", async () => {
  const { items } = await reviewerSet();
  const step = flat(await shipped("step/common-review-cycle/STEP.md"));

  expect(items[2]).toBe(
    "`product-surface-reviewer` too, only when the target holds a screen change no earlier review of the run read: an edit to a UI contract's screen, or to the code, tests or styles that render one, or to a path `uiux.surfacePaths` declares. An uncertain case counts as a screen change (`.qfai/assistant/skill/qfai-implement/references/ui-affecting.md#routing`);",
  );
  expect(step).not.toContain("On a flow a UI contract with screens serves");
  // A parent skill invoked by name keeps its own reviewers; the rule binds a workflow run.
  expect(flat(await shipped("step/sdd-triage/STEP.md"))).toContain(
    "`product-surface-reviewer` joins a review in a workflow run only for a screen change, as `common-review-cycle`'s reviewer set says; `qfai-sdd` invoked by name keeps the reviewers its own `## Review` section names.",
  );
  expect(reviews(await planOf("change"))).toEqual(["spec:spec", "note:code"]);
  expect(reviews(await planOf("fix"))).toEqual(["spec:spec", "note:code"]);
});

// QFAI:EX-0001-0225-16
it("A declared surface path and an uncertain case both count as a screen change, as the UI routing reference says", async () => {
  const { items } = await reviewerSet();
  const routing = flat(
    /## Routing([\s\S]*?)\n## /.exec(
      await shipped("skill/qfai-implement/references/ui-affecting.md"),
    )?.[1] ?? "",
  );

  expect(items[2]).toContain("or to a path `uiux.surfacePaths` declares");
  expect(items[2]).toContain("An uncertain case counts as a screen change");
  expect(items[2]).toContain("references/ui-affecting.md#routing");
  expect(routing).toContain("a changed path matches a declared UI surface path");
  expect(routing).toContain("route an unresolved case as UI affecting");
  expect(reviews(await planOf("fix"))).toEqual(["spec:spec", "note:code"]);
});

// QFAI:EX-0001-0225-13
it("A review whose target only resolves conflicts between reviewed sides gets no reviewer, and the report says so", async () => {
  const { after } = await reviewerSet();
  const step = await shipped("step/common-review-cycle/STEP.md");
  const gate = flat(/## Gate([\s\S]*)$/.exec(step)?.[1] ?? "");

  expect(after).toMatch(
    /^A review whose target's only edits resolve the conflicts of a merge or a branch update between sides that were each already reviewed gets no reviewer\./,
  );
  expect(after).toContain("A resolution that adds content neither side had is not conflict-only.");
  expect(after).toContain("The stage report names the merge and why no reviewer ran.");
  expect(after).toContain(
    "Where resolving conflicts is the request itself, a resolution that touches a story-tree file or a contract is not exempt: it gets the code review, and `architecture-reviewer` too for a contract. A conflict confined to `decisions.md`, its pages and `open-questions.md` is resolved by merging the base, whose union merge keeps both sides' rows; that merge edits no row and gets no reviewer.",
  );
  expect(gate).toContain(
    "the stage report names each verdict and each answer, or says why the review dispatched no reviewer.",
  );
});

// QFAI:EX-0001-0225-17
it("A code review of a small literal-only change gets no reviewer, and both reports say so", async () => {
  const { after } = await reviewerSet();
  const step = await shipped("step/common-review-cycle/STEP.md");
  const writes = flat(/## Writes([\s\S]*?)\n## /.exec(step)?.[1] ?? "");
  const gate = flat(/## Gate([\s\S]*)$/.exec(step)?.[1] ?? "");

  expect(after).toContain(
    "In a workflow run, a code review whose target replaces at most five lines, a replaced line counting once, and no line added or removed, each changing only a literal value such as a version, a number, a name or a flag in a configuration or build file, gets no reviewer.",
  );
  expect(after).toContain(
    "A change to code, tests, a story-tree or contract file, a screen or a file's structure is not literal-only, and neither is a change that touches permissions, secrets, credentials or tokens; a URL, host, registry, image or action reference; a dependency or tool version resolved from the network; a workflow trigger; a setting that turns a check, lint rule, type check, gate or test on or off; any text inside a shell command, script or recipe; or a package's own version, or any value a release, tag or publish job reads.",
  );
  expect(after).toContain(
    "The stage report and the final report both name the skip, the changed lines and why no reviewer ran.",
  );
  expect(writes).toContain(
    "For a code review skipped as a small literal-only change: the skip, the changed lines and why no reviewer ran, in the stage report and in the final report.",
  );
  expect(gate).toContain(
    "For a code review skipped as a small literal-only change, the stage report names the skip, the changed lines and why, and records the skip for the final report.",
  );
  expect(reviews(await planOf("upkeep"))).toEqual(["note:code"]);
});

it("The entry skill's review step names the reviewer of each kind and leaves the rest to the review step", async () => {
  const run = await runReviewStep();
  const { items } = await reviewerSet();

  expect(roles(run)).toEqual(roles(items[0] ?? ""));
  expect(run).toContain(
    "After a stage whose `review` is `spec`, `requirements-reviewer` reviews; for `code`, `implementation-reviewer`.",
  );
  expect(run).toContain(
    "`common-review-cycle` says who else joins and when no reviewer is needed.",
  );
  expect(run).toContain("No agent reviews its own work. Fix or answer each finding once.");
});
