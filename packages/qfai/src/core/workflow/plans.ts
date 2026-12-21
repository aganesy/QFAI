import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { getInitAssetsDir } from "../../shared/assets.js";
import { isRecord } from "./parse.js";
import { parsePlan, type PlanLoad, type PlanRefusal, type WorkflowPlanFile } from "./planFormat.js";
import { stepPath } from "./steps.js";
import { WORK_TYPES, type WorkType } from "./types.js";

export { WORK_TYPES, type WorkType } from "./types.js";
export {
  parsePlan,
  type PlanLoad,
  type PlanRefusal,
  type PlanRefusalReason,
  type PlanStage,
  type PlanStep,
  type WorkflowPlanFile,
} from "./planFormat.js";

// Where the plans sit: in the installed package, never in a project.
export function packagePlansDir(): string {
  return path.resolve(getInitAssetsDir(), "..", "defaults", "workflows");
}

// The file's text, `undefined` when it does not exist, and `null` when it cannot be read.
async function readIfPresent(file: string): Promise<string | null | undefined> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isRecord(error) && error.code === "ENOENT") return undefined;
    return null;
  }
}

// One of the package's plans, loaded or refused.
async function loadPackagePlan(type: WorkType): Promise<PlanLoad> {
  const text = await readIfPresent(path.join(packagePlansDir(), `${type}.yml`));
  if (text === undefined) {
    return { ok: false, refusals: [{ type, reason: "file-missing", subject: type }] };
  }
  if (text === null) {
    return { ok: false, refusals: [{ type, reason: "unreadable", subject: type }] };
  }
  return parsePlan(text, type);
}

// The package's own plans. A shipped plan that does not load is a defect of the package, so
// here it throws.
export async function loadBuiltInPlans(): Promise<WorkflowPlanFile[]> {
  return Promise.all(
    WORK_TYPES.map(async (type) => {
      const load = await loadPackagePlan(type);
      if (!load.ok) throw new Error(`The packaged ${type} plan does not load.`);
      return load.plan;
    }),
  );
}

// Every step the loaded plans name, with the first work type naming it.
function planSteps(plans: readonly WorkflowPlanFile[]): Map<string, string> {
  const steps = new Map<string, string>();
  for (const plan of plans) {
    for (const step of plan.stages.flatMap((stage) => stage.steps)) {
      if (!steps.has(step.name)) steps.set(step.name, plan.type);
    }
  }
  return steps;
}

// Each step a plan names that is not installed: `<assistant>/step/<name>/STEP.md` is no file.
async function contractRefusals(root: string, steps: Map<string, string>): Promise<PlanRefusal[]> {
  const found = await Promise.all(
    [...steps].map(async ([step, type]): Promise<PlanRefusal[]> => {
      const entry = await stat(path.join(root, stepPath(step))).catch(() => undefined);
      return entry?.isFile() ? [] : [{ type, reason: "step-missing", subject: step }];
    }),
  );
  return found.flat();
}

// One of the package's plans, refused as well when a step it names is not installed in the
// project.
export async function loadInstalledPlan(root: string, type: WorkType): Promise<PlanLoad> {
  const load = await loadPackagePlan(type);
  if (!load.ok) return load;
  const missing = await contractRefusals(root, planSteps([load.plan]));
  return missing.length > 0 ? { ok: false, refusals: missing } : load;
}

// Every refusal over the package's plans and the steps they name.
export async function allPlanRefusals(projectRoot: string): Promise<PlanRefusal[]> {
  const loaded = await Promise.all(WORK_TYPES.map((type) => loadPackagePlan(type)));
  const steps = planSteps(loaded.flatMap((load) => (load.ok ? [load.plan] : [])));
  return [
    ...loaded.flatMap((load) => (load.ok ? [] : load.refusals)),
    ...(await contractRefusals(projectRoot, steps)),
  ];
}
