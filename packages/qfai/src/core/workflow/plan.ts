// `npx qfai workflow plan --type <type>`: the stages of a work type, each with the steps it may
// run and what is true when it is complete. It starts nothing and writes nothing.

import type { PlanRefusalReason } from "./planFormat.js";
import { loadInstalledPlan, type PlanRefusal, type WorkflowPlanFile } from "./plans.js";
import { stepPath } from "./steps.js";
import { isWorkType, WORK_TYPES, type WorkType } from "./types.js";

export type PlanReason = "invalid-input" | "unknown-type" | "plan-invalid" | "stale-install";

export interface PlanReasonEntry {
  reason: PlanReason;
  subject: string;
  // For `plan-invalid`: the plan file and why it does not load.
  file?: string;
  cause?: PlanRefusalReason;
}

// A step with `when` runs only where that condition holds, a pass-through step always runs and
// may show it has nothing to write, and a step with neither always runs.
export interface PlannedStep {
  name: string;
  passThrough?: true;
  when?: string;
}

export interface PlannedStage {
  id: string;
  done: string;
  review?: "spec" | "code";
  steps: PlannedStep[];
}

export type PlanDocument =
  | {
      ok: true;
      type: WorkType;
      summary: string;
      // Where a step's file sits, with `<name>` standing for the step's name.
      stepPath: string;
      stages: PlannedStage[];
      // The stage that runs only after the user approved the release, or none.
      releasePoint: string | null;
    }
  | { ok: false; message: string; reasons: PlanReasonEntry[] };

export function refusal(message: string, reasons: PlanReasonEntry[]): PlanDocument {
  return { ok: false, message, reasons };
}

export function planned(plan: WorkflowPlanFile): PlanDocument {
  return {
    ok: true,
    type: plan.type,
    summary: plan.summary,
    stepPath: stepPath("<name>"),
    stages: plan.stages.map((stage) => ({
      id: stage.id,
      done: stage.done,
      ...(stage.review === undefined ? {} : { review: stage.review }),
      steps: stage.steps.map((step) => ({
        name: step.name,
        ...(step.passThrough === true ? { passThrough: true as const } : {}),
        ...(step.when === undefined ? {} : { when: step.when }),
      })),
    })),
    releasePoint: plan.releasePoint ?? null,
  };
}

function planInvalid(refusals: readonly PlanRefusal[]): PlanDocument {
  const reasons = refusals.map((each) => ({
    reason: "plan-invalid" as const,
    // A refusal about an empty key or name has no subject of its own: name the plan file.
    subject: each.subject || `${each.type}.yml`,
    file: `${each.type}.yml`,
    cause: each.reason,
  }));
  const message =
    "A plan the package ships does not load in this project, so reinstall qfai or rerun its init with --force to restore the missing steps.";
  return refusal(message, reasons);
}

// The plan of a work type, or the refusal.
export async function planOf(root: string, type: string): Promise<PlanDocument> {
  if (!isWorkType(type)) {
    const message = `No work type has that name, so name one of ${WORK_TYPES.join(", ")}.`;
    return refusal(message, [{ reason: "unknown-type", subject: type || "--type" }]);
  }
  const load = await loadInstalledPlan(root, type);
  return load.ok ? planned(load.plan) : planInvalid(load.refusals);
}
