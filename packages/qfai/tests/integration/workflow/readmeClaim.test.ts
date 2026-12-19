// QFAI:AC-0001-0194-04

import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import { stageFirstRegions, typedStageSteps } from "../../helpers/readmeClaim.js";

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const REPOSITORY_ROOT = path.resolve(PACKAGE_ROOT, "..", "..");

async function text(file: string): Promise<string> {
  return (await readFile(file, "utf8")).split("\r\n").join("\n");
}

// Both READMEs, keyed by their path from the repository root.
async function readmes(): Promise<Record<string, string>> {
  return {
    "README.md": await text(path.join(REPOSITORY_ROOT, "README.md")),
    "packages/qfai/README.md": await text(path.join(PACKAGE_ROOT, "README.md")),
  };
}

// QFAI:EX-0001-0194-11
it("Both READMEs put the free-text entry first and name the words the operator types", async () => {
  const all = await readmes();
  const alignment = spawnSync(process.execPath, ["scripts/check-readme-alignment.mjs"], {
    cwd: REPOSITORY_ROOT,
    encoding: "utf8",
  });
  const words = ["stop", "off", "shadow", "active"];

  expect({
    alignment: alignment.status,
    stageFirst: Object.values(all).map((readme) => stageFirstRegions(readme)),
    missing: Object.values(all).map((readme) =>
      words.filter((word) => !readme.includes(`\`${word}\``)),
    ),
  }).toEqual({ alignment: 0, stageFirst: [[], []], missing: [[], []] });
});

// QFAI:EX-0001-0194-12
it("Neither the operating-model sequence diagram nor the quick start has the operator typing a stage", async () => {
  expect(Object.values(await readmes()).map((readme) => typedStageSteps(readme))).toEqual([[], []]);
});

it("A copy with a quick start step telling the operator to type /qfai-sdd is caught", async () => {
  const step = "2. Run `/qfai-sdd` to write the story tree.";
  const copies = Object.values(await readmes()).map((readme) =>
    readme.split("## Quick start\n\n").join(`## Quick start\n\n${step}\n`),
  );

  expect(copies.map((copy) => typedStageSteps(copy))).toEqual([[step], [step]]);
});
