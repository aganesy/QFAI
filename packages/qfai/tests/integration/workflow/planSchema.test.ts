/**
 * The shipped plan schema describes what `npx qfai workflow plan` prints: every work type's plan
 * and every refusal validate against it.
 */
import { readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020";
import { afterEach, expect, it } from "vitest";

import { field, minimalProject, removeProjects, workflow } from "./workflowProject.js";

afterEach(removeProjects);

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const schemaDir = path.join(packageRoot, "assets", "schemas", "workflow");
const PLAN = "urn:qfai:workflow:plan";

async function schemaFiles(): Promise<string[]> {
  return (await readdir(schemaDir)).filter((file) => file.endsWith(".schema.json")).sort();
}

async function loadValidator() {
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  for (const file of await schemaFiles()) {
    ajv.addSchema(JSON.parse(await readFile(path.join(schemaDir, file), "utf8")));
  }
  return (value: unknown) => ajv.validate(PLAN, value);
}

// QFAI:EX-0001-0194-15
it("The shipped plan schema carries an unversioned URN and no private marker", async () => {
  const headers = [];
  for (const file of await schemaFiles()) {
    const text = await readFile(path.join(schemaDir, file), "utf8");
    const schema: unknown = JSON.parse(text);
    headers.push([
      file,
      Reflect.get(Object(schema), "$id"),
      Reflect.get(Object(schema), "$schema"),
      /schemaVersion|commandId|"contract"\s*:|\bv\d+\.\d+/.test(text),
    ]);
  }

  expect(headers).toEqual([
    ["plan.schema.json", PLAN, "https://json-schema.org/draft/2020-12/schema", false],
  ]);
});

// BR-CLI-0020-0019
// QFAI:AC-0001-0194-05
it("The plan of every work type validates against the plan schema", async () => {
  const validate = await loadValidator();
  const root = await minimalProject();
  const verdicts = ["fix", "change", "upkeep", "decide", "release"].map((type) => {
    const planned = workflow(root, ["plan", "--type", type]);
    return [type, field(planned.json, "ok"), validate(planned.json)];
  });

  expect(verdicts.filter(([, ok, valid]) => ok !== true || valid !== true)).toEqual([]);
});

// BR-CLI-0020-0019
it("Each refusal validates against the plan schema", async () => {
  const validate = await loadValidator();
  const root = await minimalProject();
  await rm(path.join(root, ".qfai", "assistant", "step", "triage-close"), { recursive: true });
  const refused = [["plan", "--type", "sweep"], ["plan"], ["plan", "--type", "decide"]].map(
    (args) => workflow(root, args),
  );

  expect(
    refused.map((run) => [run.status, field(run.json, "reasons.0.reason"), validate(run.json)]),
  ).toEqual([
    [2, "unknown-type", true],
    [2, "invalid-input", true],
    [1, "plan-invalid", true],
  ]);
});

// BR-CLI-0020-0019
it("The plan schema refuses a step that is both pass-through and conditional, and a refusal with no reason", async () => {
  const validate = await loadValidator();
  const step = (extra: Record<string, unknown>) => ({
    ok: true,
    type: "fix",
    summary: "Repair behaviour.",
    stepPath: ".qfai/assistant/step/<name>/STEP.md",
    stages: [{ id: "edit", done: "The edit is made.", steps: [{ name: "x", ...extra }] }],
    releasePoint: null,
  });

  expect([
    validate(step({})),
    validate(step({ passThrough: true })),
    validate(step({ when: "Code changes" })),
    validate(step({ passThrough: true, when: "Code changes" })),
    validate(step({ mode: "read-only" })),
    validate({ ok: false, message: "No plan.", reasons: [] }),
  ]).toEqual([true, true, true, false, false, false]);
});
