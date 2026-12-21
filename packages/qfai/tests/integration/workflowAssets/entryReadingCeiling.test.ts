/**
 * Integration: how much text the entry makes an agent read before the first stage of a change
 * request: the shipped `qfai-run/SKILL.md` and the plan document of the work type it picks.
 */
import { describe, expect, it } from "vitest";

import { planned } from "../../../src/core/workflow/plan.js";
import { loadBuiltInPlans } from "../../../src/core/workflow/plans.js";
import { readShipped } from "../../helpers/shippedAssistant.js";

const RUN = "skill/qfai-run/SKILL.md";
const READING_CEILING = 10_000;

// A plan document as `npx qfai workflow plan --type <type>` prints it.
async function printedPlans(): Promise<{ type: string; text: string }[]> {
  const plans = await loadBuiltInPlans();
  return plans.map((plan) => ({
    type: plan.type,
    text: `${JSON.stringify(planned(plan), null, 2)}\n`,
  }));
}

describe("what the entry makes an agent read for a change request", () => {
  // BR-CLI-0015-0343
  // QFAI:AC-0001-0220-10
  // QFAI:EX-0001-0220-66
  it("keeps the entry skill and the largest plan document within 10,000 characters together", async () => {
    const skill = await readShipped(RUN);
    const plans = await printedPlans();
    expect(plans.map((plan) => plan.type)).toEqual([
      "fix",
      "change",
      "upkeep",
      "decide",
      "release",
    ]);
    const read = plans.map((plan) => `${plan.type}: ${skill.length + plan.text.length}`);
    const over = plans
      .filter((plan) => skill.length + plan.text.length > READING_CEILING)
      .map((plan) => `${plan.type}: ${skill.length + plan.text.length}`);
    expect(over, `characters read per work type: ${read.join(", ")}`).toEqual([]);
  });
});
