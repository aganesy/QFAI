/**
 * Regression guard: `.qfai/spec/.markdownlint.jsonc` is actually picked up
 * by `markdownlint-cli2` when linting files under `.qfai/spec/`.
 *
 * Rationale: if `markdownlint-cli2` stops merging the per-directory config, every
 * spec-pack MD013 threshold regressions would start firing again and CI
 * `pnpm ci:lint` would flake on content that has been intentionally exempted.
 *
 * We run the linter programmatically against a temp directory that mirrors
 * the repo-root config layout, drop a file that would be flagged without the
 * nested override, and assert zero violations.
 */

import { mkdtemp, mkdir, writeFile, copyFile, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { main as markdownlintCli2Main } from "markdownlint-cli2";

import { runInit } from "../helpers/legacyInit.js";
import { captureStdout } from "../helpers/stdout.js";
import { removeTempTree } from "../helpers/tempTree.js";

const repoRoot = path.resolve(process.cwd(), "..", "..");
const rootCli2Config = path.join(repoRoot, ".markdownlint-cli2.jsonc");
const specsDirConfig = path.join(repoRoot, ".qfai", "spec", ".markdownlint.jsonc");
const deliberationDirConfig = path.join(repoRoot, ".qfai", "deliberation", ".markdownlint.jsonc");

/** Lint `pattern` under `directory` with markdownlint-cli2 and return its exit code and output. */
async function lintUnder(
  directory: string,
  pattern: string,
): Promise<{ exitCode: number; output: string }> {
  const outputLog: string[] = [];
  const log = (...args: unknown[]) => outputLog.push(args.map((x) => String(x)).join(" "));
  const exitCode = await markdownlintCli2Main({
    directory,
    argv: [pattern],
    logMessage: log,
    logError: log,
    noRequire: true,
  });
  return { exitCode, output: outputLog.join("\n") };
}

describe("nested markdownlint config under .qfai/spec/", () => {
  it("relaxes MD013 for story-tree files via the per-directory .markdownlint.jsonc", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "qfai-md-cfg-"));
    try {
      await copyFile(rootCli2Config, path.join(tempRoot, ".markdownlint-cli2.jsonc"));
      const specsDir = path.join(tempRoot, ".qfai", "spec");
      await mkdir(specsDir, { recursive: true });
      await copyFile(specsDirConfig, path.join(specsDir, ".markdownlint.jsonc"));

      const specPackDir = path.join(specsDir, "01_policy");
      await mkdir(specPackDir, { recursive: true });
      const overLongLine = "decision: " + "x".repeat(150);
      const markdownBody = ["# 07 Decisions", "", "## DR-0001", "", `- ${overLongLine}`, ""].join(
        "\n",
      );
      await writeFile(path.join(specPackDir, "decision.md"), markdownBody, "utf-8");

      const outputLog: string[] = [];
      const logger = {
        info: (...args: unknown[]) => outputLog.push(args.map((x) => String(x)).join(" ")),
        error: (...args: unknown[]) => outputLog.push(args.map((x) => String(x)).join(" ")),
      };

      const exitCode = await markdownlintCli2Main({
        directory: tempRoot,
        argv: [".qfai/spec/**/*.md"],
        logMessage: logger.info,
        logError: logger.error,
        noRequire: true,
      });

      expect(exitCode, outputLog.join("\n")).toBe(0);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

describe("nested markdownlint config under .qfai/deliberation/", () => {
  // QFAI:EX-0001-0021-18
  it("allows repeated stage headings in a freshly initialized deliberation directory", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "qfai-init-delib-lint-"));
    try {
      await captureStdout(() => runInit({ dir: tempRoot, force: false, dryRun: false, yes: true }));
      const recordsDir = path.join(tempRoot, ".qfai", "deliberation");
      const recordPath = path.join(recordsDir, "20261113000000-lint.md");
      const record = [
        "# Deliberation record",
        "## qfai-run",
        "### Interview",
        "### Agent decisions",
        "## qfai-implement",
        "### Interview",
        "### Agent decisions",
      ].join("\n\n");
      await mkdir(recordsDir, { recursive: true });
      await writeFile(recordPath, `${record}\n`, "utf-8");

      const pattern = ".qfai/deliberation/*.md";
      const clean = await lintUnder(tempRoot, pattern);
      expect(clean.output).toContain("Linting: 1 file(s)");
      expect(clean.exitCode, clean.output).toBe(0);

      await writeFile(recordPath, `${record}\n\n### Agent decisions\n`, "utf-8");
      const duplicate = await lintUnder(tempRoot, pattern);
      expect(duplicate.exitCode, duplicate.output).toBe(1);
      expect(duplicate.output).toContain("MD024");

      const configPath = path.join(recordsDir, ".markdownlint.json");
      const adopterConfig = '{"MD024": false}\n';
      await writeFile(configPath, adopterConfig, "utf-8");
      await captureStdout(() => runInit({ dir: tempRoot, force: true, dryRun: false, yes: true }));
      expect(await readFile(configPath, "utf-8")).toBe(adopterConfig);

      await rm(configPath);
      const yamlConfigPath = path.join(recordsDir, ".markdownlint.yaml");
      const adopterYamlConfig = "# Keep the project's headings\nMD024: false\n";
      await writeFile(yamlConfigPath, adopterYamlConfig, "utf-8");
      await captureStdout(() => runInit({ dir: tempRoot, force: true, dryRun: false, yes: true }));
      expect(await readFile(yamlConfigPath, "utf-8")).toBe(adopterYamlConfig);
      await expect(readFile(configPath, "utf-8")).rejects.toHaveProperty("code", "ENOENT");
      const kept = await lintUnder(tempRoot, pattern);
      expect(kept.exitCode, kept.output).toBe(0);
    } finally {
      await removeTempTree(tempRoot);
    }
  });

  // A deliberation record passes QFAI-DELIB-001 on its layout alone, and once
  // committed its prose may not be edited, so a long Subject line must not fail
  // the lint.
  const overLongSubject = "The run was asked to settle" + " the subject".repeat(20) + ".";
  const record = (subject: string) =>
    ["# Deliberation record: lint", "", "## Subject", "", subject, ""].join("\n");

  // QFAI:EX-0001-0021-19
  it.each([
    { file: ".markdownlint-cli2.jsonc", contents: '{"config":{"MD013":false}}\n' },
    { file: path.join(".qfai", ".markdownlint.json"), contents: '{"MD013":false}\n' },
  ])(
    "keeps the line-length rule inherited from $file when init runs",
    async ({ file, contents }) => {
      const tempRoot = await mkdtemp(path.join(os.tmpdir(), "qfai-init-parent-md-"));
      try {
        const adopterConfig = path.join(tempRoot, file);
        await mkdir(path.dirname(adopterConfig), { recursive: true });
        await writeFile(adopterConfig, contents, "utf-8");
        await captureStdout(() =>
          runInit({ dir: tempRoot, force: true, dryRun: false, yes: true }),
        );

        const recordsDir = path.join(tempRoot, ".qfai", "deliberation");
        await mkdir(recordsDir, { recursive: true });
        await writeFile(path.join(recordsDir, "20261113000000-lint.md"), record(overLongSubject));
        const run = await lintUnder(tempRoot, ".qfai/deliberation/*.md");

        expect(run.output).toContain("Linting: 1 file(s)");
        expect(run.exitCode, run.output).toBe(0);
        expect(await readFile(adopterConfig, "utf-8")).toBe(contents);
        await expect(readFile(path.join(recordsDir, ".markdownlint.json"))).rejects.toHaveProperty(
          "code",
          "ENOENT",
        );
      } finally {
        await removeTempTree(tempRoot);
      }
    },
  );

  it("exempts a record's long prose line from MD013", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "qfai-md-delib-"));
    try {
      await copyFile(rootCli2Config, path.join(tempRoot, ".markdownlint-cli2.jsonc"));
      const recordsDir = path.join(tempRoot, ".qfai", "deliberation");
      await mkdir(recordsDir, { recursive: true });
      await copyFile(deliberationDirConfig, path.join(recordsDir, ".markdownlint.jsonc"));
      await writeFile(
        path.join(recordsDir, "20261113000000-lint.md"),
        record(overLongSubject),
        "utf-8",
      );

      const { exitCode, output } = await lintUnder(tempRoot, ".qfai/deliberation/**/*.md");

      expect(exitCode, output).toBe(0);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("still reports the same line outside the records directory", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "qfai-md-delib-"));
    try {
      await copyFile(rootCli2Config, path.join(tempRoot, ".markdownlint-cli2.jsonc"));
      const otherDir = path.join(tempRoot, "docs");
      await mkdir(otherDir, { recursive: true });
      await writeFile(path.join(otherDir, "note.md"), record(overLongSubject), "utf-8");

      const { exitCode, output } = await lintUnder(tempRoot, "docs/**/*.md");

      expect(exitCode).not.toBe(0);
      expect(output).toMatch(/MD013/);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
