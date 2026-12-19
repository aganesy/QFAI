/**
 * Integration: the shipped domain-language step, where the plans run it, and the skills that
 * list it. Reads the shipped step and skill files and the built-in plans.
 */
import { describe, expect, it } from "vitest";

import {
  flat,
  frontMatterOf,
  planStageSteps,
  readShipped,
  sectionOf,
} from "../../helpers/shippedAssistant.js";

const STEP = "common-domain-language";

async function skillSteps(skill: string): Promise<unknown> {
  return frontMatterOf(await readShipped(`skill/${skill}/SKILL.md`)).steps;
}

describe("where the plans run the domain-language step", () => {
  // QFAI:AC-0001-0318-01
  // QFAI:EX-0001-0318-01
  it("runs it between research and interview in the discussion stage", async () => {
    const stage = (await planStageSteps("decide")).find((each) => each.id === "discussion");
    expect(stage?.steps.slice(0, 3)).toEqual([
      { name: "discussion-research" },
      { name: STEP, passThrough: true },
      { name: "discussion-interview" },
    ]);
  });

  // QFAI:EX-0001-0318-02
  it("runs it pass-through, just before sdd-triage, in the specification stage", async () => {
    const steps = (await planStageSteps("change")).find((each) => each.id === "spec")?.steps ?? [];
    const at = steps.findIndex((step) => step.name === STEP);
    expect(steps[at]).toEqual({ name: STEP, passThrough: true });
    expect(steps[at + 1]?.name).toBe("sdd-triage");
  });
});

describe("what the step file says", () => {
  // QFAI:AC-0001-0318-02
  // QFAI:EX-0001-0318-03
  it("reads the glossary, writes by stage, and keeps definitions the user's", async () => {
    const text = await readShipped(`step/${STEP}/STEP.md`);
    expect(frontMatterOf(text)).toMatchObject({ name: STEP, owner: "common" });
    const body = flat(text);
    for (const phrase of [
      "glossary.md",
      "Avoid",
      "Context",
      "open-questions.md",
      "edge case",
      "cite the use",
      "no recommended answer",
      "critical decision",
    ]) {
      expect(body, phrase).toContain(phrase);
    }
    expect(body).toMatch(/names a rejected word as a word.*code span/i);
    const check = flat(await readShipped("skill/qfai-grilling/references/glossary-check.md"));
    expect(check).toMatch(/named as a word only in a code span kept on one line/i);
    expect(flat(sectionOf(text, "## Passes when"))).toMatch(/Read first: .*the step passes/i);
    expect(flat(sectionOf(text, "## Gate"))).not.toBe("");
  });
});

describe("terms a discussion settled", () => {
  // QFAI:EX-0001-0318-05
  it("are written into the glossary by the specification stage, which does not pass while one waits", async () => {
    const text = await readShipped(`step/${STEP}/STEP.md`);
    expect(flat(text)).toMatch(
      /specification stage writes a settled-term row .* into the glossary, then deletes that row/i,
    );
    expect(flat(sectionOf(text, "## Passes when"))).toMatch(
      /no settled-term row it consumes waits/i,
    );
    expect(flat(text)).toMatch(/discussion stage writes no glossary row/i);
    expect(flat(text)).toMatch(/term, definition and context are all those an Interview row/i);
    expect(flat(text)).toMatch(/another discussion settled in another context, stays as it is/i);
  });

  // QFAI:EX-0001-0318-06
  it("runs the sdd-triage preflight before the first write, and writes nothing when it stops", async () => {
    const text = await readShipped(`step/${STEP}/STEP.md`);
    const before = flat(sectionOf(text, "## Before the first write"));
    expect(before).toContain("npx qfai sdd preflight --record");
    expect(before).toMatch(/When Stage 0 stops, write nothing to the story tree/i);
    expect(before).toMatch(/report which Stage 0 stop condition applied/i);
    expect(before).toMatch(/leave `01_policy\/glossary.md` and `open-questions.md` as they are/);
    expect(text.indexOf("## Before the first write")).toBeLessThan(text.indexOf("## Procedure"));
  });

  // QFAI:EX-0001-0318-07
  it("takes an import or an explicit requirement when no record is consumed", async () => {
    const before = flat(
      sectionOf(await readShipped(`step/${STEP}/STEP.md`), "## Before the first write"),
    );
    expect(before).toContain("--import <path>");
    expect(before).toMatch(/explicit requirement as supplied/i);
    expect(flat(await readShipped(`step/${STEP}/STEP.md`))).toMatch(
      /consumes no record consumes no such row/i,
    );
  });
});

describe("the skills that list the step", () => {
  // QFAI:AC-0001-0318-03
  // QFAI:EX-0001-0318-04
  it("puts it between research and interview, and first in qfai-sdd", async () => {
    expect(await skillSteps("qfai-discussion")).toEqual([
      "discussion-research",
      STEP,
      "discussion-interview",
    ]);
    const sdd = await skillSteps("qfai-sdd");
    expect(Array.isArray(sdd) ? sdd[0] : undefined).toBe(STEP);
  });
});
