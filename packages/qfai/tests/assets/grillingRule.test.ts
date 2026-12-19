import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// tests/assets/<this file> -> tests -> packages/qfai -> packages -> repo root
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

describe("the grilling rule says when a session is held and when none is", () => {
  // QFAI:EX-0001-0223-13
  it("states the boundary in the rule", async () => {
    const rule = (
      await readFile(
        path.join(repoRoot, "packages/qfai/assets/init/root/.agents/rules/grilling.md"),
        "utf-8",
      )
    ).replace(/\s+/g, " ");
    expect(rule).toContain("**Delegated is the default where a session is held.**");
    expect(rule).toMatch(/\| None +\| A step with no such decision +\|/);
  });
});
