/**
 * On the tree `qfai init` writes, every work type's plan loads, and each step it names is a file
 * at the step path the plan gives.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, expect, it } from "vitest";

import { legacyInitArguments } from "../../helpers/legacyInitArguments.js";
import { removeTempTree } from "../../helpers/tempTree.js";
import { CLI, field, workflow } from "./workflowProject.js";

let initRoot = "";

beforeAll(async () => {
  initRoot = await mkdtemp(path.join(os.tmpdir(), "qfai-plan-steps-"));
  const init = spawnSync(process.execPath, legacyInitArguments(CLI, ["init", "--yes"]), {
    cwd: initRoot,
    encoding: "utf8",
  });
  if (init.status !== 0) throw new Error(`qfai init: ${init.stderr}`);
}, 180_000);

afterAll(async () => {
  await removeTempTree(initRoot);
});

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

// QFAI:AC-0001-0210-01
// QFAI:EX-0001-0210-01
it.each(["fix", "change", "upkeep", "decide", "release"])(
  "qfai init installs every step the %s plan names",
  (type) => {
    const planned = workflow(initRoot, ["plan", "--type", type]);
    const stepPath = String(field(planned.json, "stepPath"));
    const names = list(field(planned.json, "stages")).flatMap((stage) =>
      list(field(stage, "steps")).map((step) => String(field(step, "name"))),
    );
    const missing = names.filter(
      (name) => !existsSync(path.join(initRoot, ...stepPath.replace("<name>", name).split("/"))),
    );

    expect({ status: planned.status, named: names.length > 0, missing }).toEqual({
      status: 0,
      named: true,
      missing: [],
    });
  },
);
