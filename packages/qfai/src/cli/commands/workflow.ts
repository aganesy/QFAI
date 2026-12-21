import { planOf, type PlanDocument } from "../../core/workflow/plan.js";
import { WORK_TYPES } from "../../core/workflow/types.js";
import { EXIT_CODES } from "../lib/exitCodes.js";

// The one operation, as `npx qfai workflow --help` or `-h` prints it. Help and the version
// (`--version` or `-V`) are the outputs that are not a JSON document.
export const WORKFLOW_HELP = [
  "plan --type <type>   Print the stages and steps of a work type",
  `                     Types: ${WORK_TYPES.join(", ")}`,
].join("\n");

export interface WorkflowOptions {
  root: string;
  type: string;
}

// Every invocation but help (`--help`, `-h`) and version (`--version`, `-V`) prints exactly one
// JSON document on stdout.
export function emitPlanDocument(document: PlanDocument): number {
  process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
  if (document.ok) return EXIT_CODES.ok;
  const unreadable = document.reasons.some(
    (each) => each.reason === "plan-invalid" || each.reason === "stale-install",
  );
  return unreadable ? EXIT_CODES.findings : EXIT_CODES.inputError;
}

// `npx qfai workflow plan --type <type>`.
export async function runWorkflowPlan(options: WorkflowOptions): Promise<number> {
  return emitPlanDocument(await planOf(options.root, options.type));
}
