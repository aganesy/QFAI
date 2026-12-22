import { readFile } from "node:fs/promises";
import path from "node:path";

import { parsePlan, type WorkflowPlanFile } from "../../src/core/workflow/planFormat.js";
import { packagePlansDir, WORK_TYPES } from "../../src/core/workflow/plans.js";

// The package's own plans, in work-type order. A shipped plan that does not load is a defect of
// the package, so here it throws.
export async function loadBuiltInPlans(): Promise<WorkflowPlanFile[]> {
  return Promise.all(
    WORK_TYPES.map(async (type) => {
      const load = parsePlan(
        await readFile(path.join(packagePlansDir(), `${type}.yml`), "utf8"),
        type,
      );
      if (!load.ok) throw new Error(`The packaged ${type} plan does not load.`);
      return load.plan;
    }),
  );
}
