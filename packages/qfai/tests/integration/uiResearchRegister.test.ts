/**
 * Acceptance of the UI research register warnings: `.qfai/catalog/ui-research.yaml` read through
 * `validateProject`, over a project that holds the register and nothing else UI-related.
 */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { Issue } from "../../src/core/types.js";
import { validateProject } from "../../src/core/validate.js";

const REGISTER = ".qfai/catalog/ui-research.yaml";
const roots: string[] = [];

afterEach(async () => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root) await rm(root, { recursive: true, force: true });
  }
});

async function projectWith(register: string | null): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "qfai-ui-research-at-"));
  roots.push(root);
  await writeFile(path.join(root, "qfai.config.yaml"), "uiux:\n  surfacePaths: []\n", "utf-8");
  if (register !== null) {
    const file = path.join(root, ...REGISTER.split("/"));
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, register, "utf-8");
  }
  return root;
}

async function ures(root: string): Promise<Issue[]> {
  const result = await validateProject(root, undefined, { profile: "prototyping" });
  return result.issues.filter((found) => found.code.startsWith("QFAI-URES-"));
}

const VALID = [
  "sources:",
  "  - id: SRC-0001",
  "    title: Date picker dialog pattern",
  "    url: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/",
  "    published: 2025-01-10",
  "  - id: SRC-0002",
  "    title: Reading the installed react-day-picker",
  "    type: primary",
  "    locator: pnpm-lock.yaml",
  "    observed: 2026-12-01",
  "    package: react-day-picker",
  "    version: 9.4.2",
  "entries:",
  "  - subject: calendar",
  "    findings:",
  "      - finding: The grid moves focus by day with the arrow keys.",
  "        source_ids: [SRC-0001]",
  "        action: adopt",
  "        reason: Checked against the installed react-day-picker keyboard handling.",
  "      - finding: A week-number column.",
  "        source_ids: [SRC-0001, SRC-0002]",
  "        action: defer",
  "        reason: Nothing in the repository was checked against it yet.",
  "",
].join("\n");

// QFAI:AC-0001-0319-06
describe("qfai validate warns about a register that later runs cannot rely on", () => {
  it("raises nothing for a register of the right shape", async () => {
    expect(await ures(await projectWith(VALID))).toEqual([]);
  });

  // QFAI:EX-0001-0319-07
  it("raises one shape warning when entries is a mapping", async () => {
    const register = VALID.replace(/entries:[\s\S]*$/, "entries:\n  calendar: {}\n");
    const found = await ures(await projectWith(register));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-001"]);
    expect(found[0]?.file).toBe(REGISTER);
    expect(found[0]?.message).toContain("entries");
  });

  it("raises one shape warning for a register that does not parse", async () => {
    const found = await ures(await projectWith("sources: [\n"));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-001"]);
  });

  it("raises one shape warning for an action outside the vocabulary", async () => {
    const found = await ures(await projectWith(VALID.replace("action: defer", "action: apply")));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-001"]);
    expect(found[0]?.message).toContain("action");
  });

  it("raises one shape warning for a subject written twice", async () => {
    const twice = `${VALID}  - subject: calendar\n    findings:\n      - finding: x\n        source_ids: [SRC-0001]\n        action: adopt\n        reason: y\n`;
    const found = await ures(await projectWith(twice));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-001"]);
    expect(found[0]?.message).toContain("calendar");
  });

  // QFAI:EX-0001-0319-08
  it("names the entry and the source ID a finding cites but the register lacks", async () => {
    const register = VALID.replace("source_ids: [SRC-0001]", "source_ids: [SRC-0009]");
    const found = await ures(await projectWith(register));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-002"]);
    expect(found[0]?.message).toContain("calendar");
    expect(found[0]?.message).toContain("SRC-0009");
  });

  // QFAI:EX-0001-0319-09
  it("names the source and the date an explicitly external source lacks", async () => {
    const register = VALID.replace(
      "    type: primary\n    locator: pnpm-lock.yaml\n    observed: 2026-12-01\n",
      "    type: external\n    url: https://daypicker.dev/\n",
    );
    const found = await ures(await projectWith(register));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-003"]);
    expect(found[0]?.message).toContain("SRC-0002");
    expect(found[0]?.message).toContain("published");
  });

  // QFAI:EX-0001-0319-17
  it("names the source that records a package with no version", async () => {
    const found = await ures(await projectWith(VALID.replace("    version: 9.4.2\n", "")));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-003"]);
    expect(found[0]?.message).toContain("SRC-0002");
    expect(found[0]?.message).toContain("version");
  });

  it("names the locator a primary source lacks", async () => {
    const found = await ures(await projectWith(VALID.replace("    locator: pnpm-lock.yaml\n", "")));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-003"]);
    expect(found[0]?.message).toContain("locator");
  });

  it("raises only the shape warning when the shape breaks beside other problems", async () => {
    const register = VALID.replace("    published: 2025-01-10\n", "")
      .replace("source_ids: [SRC-0001]", "source_ids: [SRC-0009]")
      .replace("action: defer", "action: apply");
    const found = await ures(await projectWith(register));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-001"]);
  });

  it.each([
    [
      "a repeated source id",
      (text: string) => text.replace("id: SRC-0002", "id: SRC-0001"),
      "SRC-0001",
    ],
    [
      "a source with no id",
      (text: string) => text.replace("  - id: SRC-0002\n    title", "  - title"),
      "id",
    ],
    [
      "a source type outside the vocabulary",
      (text: string) => text.replace("type: primary", "type: hearsay"),
      "type",
    ],
    [
      "an entry with an empty findings list",
      (text: string) => text.replace(/ {4}findings:[\s\S]*$/u, "    findings: []\n"),
      "findings",
    ],
  ])("raises one shape warning for %s", async (_label, mutate, named) => {
    const found = await ures(await projectWith(mutate(VALID)));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-001"]);
    expect(found[0]?.message).toContain(named);
  });

  // QFAI:EX-0001-0319-16
  it("raises nothing outside the profiles that run the check", async () => {
    const register = VALID.replace(/entries:[\s\S]*$/u, "entries:\n  calendar: {}\n");
    const root = await projectWith(register);
    const result = await validateProject(root, undefined, { profile: "sdd" });
    expect(result.issues.filter((found) => found.code.startsWith("QFAI-URES-"))).toEqual([]);
  });

  it("counts a date that is not YYYY-MM-DD as missing", async () => {
    const register = VALID.replace("observed: 2026-12-01", "observed: last week");
    const found = await ures(await projectWith(register));
    expect(found.map((item) => item.code)).toEqual(["QFAI-URES-003"]);
    expect(found[0]?.message).toContain("observed");
  });

  // QFAI:EX-0001-0319-10
  it("raises nothing for a project with no register", async () => {
    expect(await ures(await projectWith(null))).toEqual([]);
  });
});
