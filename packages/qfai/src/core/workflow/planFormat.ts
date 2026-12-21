import { parse as parseYaml } from "yaml";

import { isRecord } from "./parse.js";
import { SEAM_STEP } from "./steps.js";
import { isWorkType, type WorkType } from "./types.js";

// One step of a stage. A step with `when` runs only where that condition holds; a pass-through
// step always runs and may show it has nothing to write.
export interface PlanStep {
  name: string;
  passThrough?: boolean;
  when?: string;
}

export interface PlanStage {
  id: string;
  // What is true when the stage is complete.
  done: string;
  steps: PlanStep[];
  // The review that follows the stage: the specification review or the code review.
  review?: "spec" | "code";
}

export interface WorkflowPlanFile {
  type: WorkType;
  summary: string;
  stages: PlanStage[];
  // The stage that runs only after the user approved the release.
  releasePoint?: string;
}

export type PlanRefusalReason =
  | "file-missing"
  | "unreadable"
  | "not-mapping"
  | "unknown-key"
  | "type-name"
  | "shape"
  | "seam"
  | "point"
  | "step-missing";

// Why a plan was refused, and the key, stage or step the refusal is about.
export interface PlanRefusal {
  type: string;
  reason: PlanRefusalReason;
  subject: string;
}

export type PlanLoad =
  { ok: true; plan: WorkflowPlanFile } | { ok: false; refusals: PlanRefusal[] };

const PLAN_KEYS = ["type", "summary", "stages", "releasePoint"];
const STAGE_KEYS = ["id", "done", "steps", "review"];
const STEP_KEYS = ["step", "passThrough", "when"];

type Fault = Omit<PlanRefusal, "type">;

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function unknownKeys(value: Record<string, unknown>, known: readonly string[]): Fault[] {
  return Object.keys(value)
    .filter((key) => !known.includes(key))
    .map((subject) => ({ reason: "unknown-key", subject }));
}

// A step is its name, or a mapping that names it and makes it pass-through or conditional.
function stepOf(value: unknown, stage: string): PlanStep | Fault[] {
  if (isText(value))
    return value === SEAM_STEP ? [{ reason: "seam", subject: stage }] : { name: value };
  if (!isRecord(value) || !isText(value.step)) return [{ reason: "shape", subject: stage }];
  const { step, passThrough, when } = value;
  const faults = unknownKeys(value, STEP_KEYS);
  if (step === SEAM_STEP) faults.push({ reason: "seam", subject: stage });
  const marked = passThrough === true ? 1 : 0;
  const conditional = when === undefined ? 0 : 1;
  const wrongValue =
    (passThrough !== undefined && passThrough !== true) || (when !== undefined && !isText(when));
  // The mapping form says one thing about the step: pass-through, or the condition it runs under.
  if (wrongValue || marked + conditional !== 1) faults.push({ reason: "shape", subject: step });
  if (faults.length > 0) return faults;
  return isText(when) ? { name: step, when } : { name: step, passThrough: true };
}

function stageOf(value: unknown, index: number): PlanStage | Fault[] {
  const position = `stages[${index}]`;
  if (!isRecord(value) || !isText(value.id)) return [{ reason: "shape", subject: position }];
  const { id, done, review } = value;
  const faults = unknownKeys(value, STAGE_KEYS);
  if (!isText(done)) faults.push({ reason: "shape", subject: `${id}.done` });
  if (review !== undefined && review !== "spec" && review !== "code") {
    faults.push({ reason: "shape", subject: `${id}.review` });
  }
  const listed = Array.isArray(value.steps) ? value.steps : [];
  if (listed.length === 0) faults.push({ reason: "shape", subject: `${id}.steps` });
  const steps: PlanStep[] = [];
  for (const each of listed) {
    const step = stepOf(each, id);
    if (Array.isArray(step)) faults.push(...step);
    else steps.push(step);
  }
  if (faults.length > 0 || !isText(done)) return faults;
  return { id, done, steps, ...(review === "spec" || review === "code" ? { review } : {}) };
}

// The plan a file holds, or every reason it is not one. `expected` is the work type the file is
// named for.
export function parsePlan(text: string, expected: string): PlanLoad {
  const refuse = (faults: readonly Fault[]): PlanLoad => ({
    ok: false,
    refusals: faults.map((fault) => ({ type: expected, ...fault })),
  });
  let parsed: unknown;
  try {
    parsed = parseYaml(text);
  } catch {
    return refuse([{ reason: "unreadable", subject: expected }]);
  }
  if (!isRecord(parsed)) return refuse([{ reason: "not-mapping", subject: expected }]);
  const { type, summary, releasePoint } = parsed;
  const faults = unknownKeys(parsed, PLAN_KEYS);
  if (!isWorkType(type) || type !== expected) faults.push({ reason: "type-name", subject: "type" });
  if (!isText(summary)) faults.push({ reason: "shape", subject: "summary" });
  const listed = Array.isArray(parsed.stages) ? parsed.stages : [];
  if (listed.length === 0) faults.push({ reason: "shape", subject: "stages" });
  const stages: PlanStage[] = [];
  listed.forEach((each, index) => {
    const stage = stageOf(each, index);
    if (Array.isArray(stage)) faults.push(...stage);
    else stages.push(stage);
  });
  const ids = stages.map((stage) => stage.id);
  for (const id of new Set(ids.filter((id, index) => ids.indexOf(id) !== index))) {
    faults.push({ reason: "shape", subject: id });
  }
  if (releasePoint !== undefined && !(isText(releasePoint) && ids.includes(releasePoint))) {
    faults.push({ reason: "point", subject: "releasePoint" });
  }
  if (faults.length > 0 || !isText(summary) || !isWorkType(type)) return refuse(faults);
  return {
    ok: true,
    plan: { type, summary, stages, ...(isText(releasePoint) ? { releasePoint } : {}) },
  };
}
