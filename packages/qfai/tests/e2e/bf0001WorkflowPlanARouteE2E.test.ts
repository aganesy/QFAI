import { legacyInitArguments } from "../helpers/legacyInitArguments.js";
// QFAI:BF-0001
/**
 * E2E: a work type is planned on a fresh `qfai init` project.
 *
 * Every step the plan names is an installed `STEP.md`, the work type a step's result moves the
 * run to is planned the same way, and nothing is written into the project.
 */
import { spawnSync } from "node:child_process";
import { access, mkdtemp, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, expect, it } from "vitest";

import { assertBuiltCliFresh } from "../helpers/builtCli.js";
import { removeTempTree } from "../helpers/tempTree.js";

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLI = path.join(PACKAGE_ROOT, "dist", "cli", "index.mjs");
assertBuiltCliFresh(CLI);

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempTree(root)));
});

function qfai(root: string, args: string[]) {
  const result = spawnSync(process.execPath, legacyInitArguments(CLI, args), {
    cwd: root,
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout };
}

async function tree(root: string): Promise<string> {
  return JSON.stringify((await readdir(root, { recursive: true })).sort());
}

interface PlannedDocument {
  type?: string;
  stepPath?: string;
  stages?: { steps: { name: string }[] }[];
}

it("A fix is planned, the upkeep its diagnosis moves to is planned the same way, and nothing is written", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "qfai-plan-e2e-"));
  roots.push(root);
  expect(qfai(root, ["init", "--yes"]).status).toBe(0);
  const before = await tree(root);

  const planned = qfai(root, ["workflow", "plan", "--type", "fix"]);
  const moved = qfai(root, ["workflow", "plan", "--type", "upkeep"]);
  const plans: PlannedDocument[] = [JSON.parse(planned.stdout), JSON.parse(moved.stdout)];
  const paths = plans.flatMap((plan) =>
    (plan.stages ?? []).flatMap((stage) =>
      stage.steps.map((step) => (plan.stepPath ?? "").replace("<name>", step.name)),
    ),
  );
  const missing = [];
  for (const file of paths) {
    const found = await access(path.join(root, file)).then(
      () => true,
      () => false,
    );
    if (!found) missing.push(file);
  }

  expect({
    status: [planned.status, moved.status],
    types: plans.map((plan) => plan.type),
    steps: paths.length > 0,
    missing,
    unchanged: (await tree(root)) === before,
  }).toEqual({
    status: [0, 0],
    types: ["fix", "upkeep"],
    steps: true,
    missing: [],
    unchanged: true,
  });
});
