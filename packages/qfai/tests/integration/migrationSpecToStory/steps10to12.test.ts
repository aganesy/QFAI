import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFile,
  chmod,
  cp,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  readlink,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

import { runInit } from "../../helpers/legacyInit.js";
import { ensureRootGitignoreEntries } from "../../../src/core/init/rootGitignore.js";
import { collectTemplateFiles } from "../../../src/core/fs/templateCopy.js";
import { loadConfig, readWorkflowMode } from "../../../src/core/config.js";
import { allPlanRefusals } from "../../../src/core/workflow/plans.js";
import { isRecord } from "../../../src/core/workflow/parse.js";
import { runStep } from "../../../src/migration/specToStory/harness.js";
import { getInitAssetsDir } from "../../../src/shared/assets.js";
import { deleteE2eCaseAnnotation } from "../../helpers/migrationE2eAnnotation.js";
import { captureStdout } from "../../helpers/stdout.js";
import { removeTempTree } from "../../helpers/tempTree.js";

const PACKAGE_ROOT = path.resolve(__dirname, "../../..");
const FIXTURE = path.join(PACKAGE_ROOT, "tests/fixtures/migration-spec-to-story/old-layout");
const CRITERIA = path.join(
  PACKAGE_ROOT,
  "tests/fixtures/bf0004MigrationCutover/legacy-criteria.md",
);
const ASSISTANT_ASSETS = path.join(getInitAssetsDir(), ".qfai/assistant");
const SKILL_ASSETS = path.join(ASSISTANT_ASSETS, "skill");
const STEP_ASSETS = path.join(ASSISTANT_ASSETS, "step");
const HOST_SKILL_DIRS = [".claude/skills", ".agents/skills", ".codex/skills", ".github/skills"];
// The line that earlier releases seeded; step 11 neither adds nor removes it.
const EARLIER_LINE =
  "Send a first free-text change request to the `qfai-run` skill, which takes it through `npx qfai workflow` to completion.";
const AGENTS_TEXT = "# Our agents\n\nProject text.\n";
const CLAUDE_TEXT = "# Our Claude\n\nProject text.\n";
const STEP11_WRITE_SET = [
  ".qfai/assistant/skill/",
  ".qfai/assistant/step/",
  ...HOST_SKILL_DIRS.map((dir) => `${dir}/`),
  ".gitignore",
  ".claude/settings.json",
  ".codex/hooks.json",
  ".agents/rules/reminders.json",
];
const HOOK_FILES = [".claude/settings.json", ".codex/hooks.json"] as const;
const REMINDERS = ".agents/rules/reminders.json";
const SHIPPED_REMINDERS = path.join(getInitAssetsDir(), "root", REMINDERS);
const EARLIER_CODEX_HOOKS = path.join(
  PACKAGE_ROOT,
  "tests/fixtures/codex-hooks/earlier-hooks.json",
);
const INSTALL_CHECK_HOOK = "QFAI install check reminder";
const INSTALL_CHECK_KEY = "qfai-not-installed";
const HOOK_WRITES = HOOK_FILES.map((file) => `${file}: write from the package's hook template`);
const TRUST_CODEX_HOOKS =
  "Codex runs the hooks in .codex/hooks.json only after you review and trust them with /hooks.";
const ALREADY_DONE =
  "Already done: an earlier run migrated this project, and steps 1 to 10 have nothing left to do.";
const VERDICT_DONE = "already migrated (id-map.json present)";
const VERDICT_FOUND = "1.x layout found, migrating";
// Step 12 on a migrated project outside a git repository: nothing to list, and the scan says why
// it did not run.
const CLEAN_REPORT =
  "## Operations\nnone\n\n## Files scanned\n- not checked: the project is not a git repository\n\n## For a person\nnone\n\n";
const temporary: string[] = [];

type Run = { code: number; output: string; errors: string };

async function stepIn(root: string, step: number, args: string[] = []): Promise<Run> {
  const output: string[] = [];
  const errors: string[] = [];
  const code = await runStep(step, args, {
    cwd: root,
    stdout: { write: (value: string) => output.push(value) },
    stderr: { write: (value: string) => errors.push(value) },
  });
  return { code, output: output.join(""), errors: errors.join("") };
}

function section(report: string, name: string): string[] {
  const body = report.split(`## ${name}\n`)[1]?.split("\n## ")[0] ?? "";
  return body
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2));
}

/** Every file and link under `root` with what it holds. Directories and `.git` are left out. */
async function entries(root: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const file = path.join(entry.parentPath, entry.name);
    const relative = path.relative(root, file).split(path.sep).join("/");
    if (relative === ".git" || relative.startsWith(".git/") || entry.isDirectory()) continue;
    const content = entry.isSymbolicLink()
      ? `link:${await readlink(file)}`
      : createHash("sha256")
          .update(await readFile(file))
          .digest("hex");
    found.set(relative, content);
  }
  return found;
}

async function fingerprint(root: string): Promise<string> {
  return JSON.stringify([...(await entries(root))].sort());
}

function changedPaths(before: Map<string, string>, after: Map<string, string>): string[] {
  const all = new Set([...before.keys(), ...after.keys()]);
  return [...all].filter((file) => before.get(file) !== after.get(file)).sort();
}

/** A file's text with CRLF line endings read as LF. */
async function lfText(file: string): Promise<string> {
  return (await readFile(file, "utf8")).replace(/\r\n/g, "\n");
}

async function sameAsPackage(root: string, id: string, layer = "skill"): Promise<boolean> {
  const shipped = path.join(ASSISTANT_ASSETS, layer, id);
  const installed = path.join(root, ".qfai/assistant", layer, id);
  const files = await collectTemplateFiles(shipped);
  const present = (await readdir(installed, { recursive: true, withFileTypes: true })).filter(
    (entry) => !entry.isDirectory(),
  );
  if (present.length !== files.length) return false;
  for (const file of files) {
    const target = path.join(installed, path.relative(shipped, file));
    const installedText = await lfText(target).catch(() => null);
    if (installedText !== (await lfText(file))) return false;
  }
  return true;
}

async function shippedSkills(): Promise<string[]> {
  return (await readdir(SKILL_ASSETS)).sort();
}

async function shippedSteps(): Promise<string[]> {
  return (await readdir(STEP_ASSETS)).sort();
}

/**
 * Whether `link` is a link naming `target`. Read lexically: on Windows `fs.cp`
 * copies a directory link as a file link, which `realpath` cannot follow.
 */
async function linkReaches(link: string, target: string): Promise<boolean> {
  const stats = await lstat(link).catch(() => null);
  if (stats?.isSymbolicLink() !== true) return false;
  const named = path.resolve(path.dirname(link), await readlink(link));
  return named === target && (await lstat(target)).isDirectory();
}

async function scratch(prefix: string): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  temporary.push(root);
  return root;
}

async function oldProject(): Promise<string> {
  const root = await scratch("qfai-migrate-11-12-");
  await cp(FIXTURE, root, { recursive: true });
  await cp(CRITERIA, path.join(root, ".qfai/specs/spec-0001/03_Acceptance-Criteria.md"));
  await rename(path.join(root, "gitignore.input"), path.join(root, ".gitignore"));
  await rename(
    path.join(root, ".qfai/assistant/skill-local.input"),
    path.join(root, ".qfai/assistant/skills.local"),
  );
  await writeFile(path.join(root, "AGENTS.md"), AGENTS_TEXT);
  await writeFile(path.join(root, "CLAUDE.md"), CLAUDE_TEXT);
  for (const dir of HOST_SKILL_DIRS) {
    await mkdir(path.join(root, dir), { recursive: true });
    await symlink("../../.qfai/assistant/skills/qfai-sdd", path.join(root, dir, "qfai-sdd"), "dir");
  }
  return root;
}

async function throughStep(root: string, last: number): Promise<void> {
  for (let step = 1; step <= last; step += 1) {
    const result = await stepIn(root, step);
    if (result.code === 2) throw new Error(`Step ${step} refused: ${result.errors}`);
  }
}

async function clone(source: string): Promise<string> {
  const root = await scratch("qfai-migrate-clone-");
  await cp(source, root, { recursive: true, verbatimSymlinks: true });
  return root;
}

async function writeConfig(root: string, edit: (config: Record<string, unknown>) => void) {
  const file = path.join(root, "qfai.config.yaml");
  const parsed: unknown = parseYaml(await readFile(file, "utf8"));
  const config = isRecord(parsed) ? parsed : {};
  edit(config);
  await writeFile(file, stringifyYaml(config));
}

const MARKER = "# ── QFAI managed (generated by qfai init) ──";

function git(root: string, args: string[]): string {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout;
}

function ignored(root: string, file: string): boolean {
  return spawnSync("git", ["check-ignore", "--quiet", file], { cwd: root }).status === 0;
}

async function put(root: string, relative: string, content: string | Uint8Array): Promise<void> {
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
  await writeFile(path.join(root, relative), content);
}

/** A 1.x managed block that negates two evidence paths, with project lines below it. */
async function writeLegacyIgnore(root: string): Promise<void> {
  const file = path.join(root, ".gitignore");
  const current = await readFile(file, "utf8");
  const legacy = current.replace(
    `${MARKER}\n`,
    `${MARKER}\n!.qfai/evidence/decision/\n!.qfai/evidence/workflow/\n`,
  );
  await writeFile(file, `${legacy}!docs/keep.md\nnode_modules/\n`);
}

/** Reads a file of `root`, or `null` when nothing is there. */
async function textOrNull(root: string, relative: string): Promise<string | null> {
  return readFile(path.join(root, relative), "utf8").catch(() => null);
}

/** Replaces one test annotation with another, spelled so this file declares neither. */
async function reannotate(root: string, file: string, from: string, to: string): Promise<void> {
  const target = path.join(root, file);
  const text = await readFile(target, "utf8");
  const annotation = ["QFAI", from].join(":");
  if (!text.includes(annotation)) throw new Error(`${file} has no ${annotation}`);
  await writeFile(target, text.replace(annotation, ["QFAI", to].join(":")));
}

type EarlierMigration = { root: string; afterStep7: string };

/**
 * The tree a migration by an earlier 2.x release leaves: all twelve steps run,
 * each item they listed for a person settled, and no hook file, since that
 * release's step 11 wrote none. The fixture's agent links let step 9 repoint
 * the agent wrappers, as a project `qfai init` set up has them.
 */
async function migratedByEarlierRelease(): Promise<EarlierMigration> {
  const root = await oldProject();
  for (const [dir, name] of [
    [".claude/agents", "orchestrator.md"],
    [".github/agents", "orchestrator.agent.md"],
  ] as const) {
    await mkdir(path.join(root, dir), { recursive: true });
    await symlink(
      "../../.qfai/assistant/agents/orchestrator.md",
      path.join(root, dir, name),
      "file",
    );
  }
  let afterStep7 = "";
  for (let step = 1; step <= 12; step += 1) {
    const result = await stepIn(root, step);
    if (result.code === 2) throw new Error(`Step ${step} refused: ${result.errors}`);
    if (step === 7) afterStep7 = await clone(root);
  }
  await rm(path.join(root, ".qfai/spec/spec-0002"), { recursive: true });
  const test = "tests/integration/order.test.ts";
  await reannotate(root, test, "CON-API-0001", "API-0001");
  await reannotate(root, test, "SPEC-0001:US-0001-0001", "AC-0001-0001-01");
  await deleteE2eCaseAnnotation(root, "tests/e2e/order.test.ts");
  // What an earlier release left: no Claude Code settings, its own Codex hook
  // file, and a reminder text without the install check message.
  await rm(path.join(root, ".claude/settings.json"));
  await cp(EARLIER_CODEX_HOOKS, path.join(root, ".codex/hooks.json"));
  await writeReminderText(root, await remindersWithout(INSTALL_CHECK_KEY));
  return { root, afterStep7 };
}

/** The shipped reminder text with one message taken out. */
async function remindersWithout(key: string): Promise<string> {
  const parsed: unknown = JSON.parse(await readFile(SHIPPED_REMINDERS, "utf8"));
  if (!isRecord(parsed) || !(key in parsed)) throw new Error(`no ${key} in reminders.json`);
  const rest = Object.fromEntries(Object.entries(parsed).filter(([name]) => name !== key));
  return `${JSON.stringify(rest, null, 2)}\n`;
}

/** Writes `text` as the project's reminder text. */
async function writeReminderText(root: string, text: string): Promise<void> {
  await put(root, REMINDERS, text);
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

/**
 * What the installed install check hook prints for Claude Code and for Codex, run in `root`.
 *
 * It prints where the checkout has no launcher of its own, which no project here has.
 */
async function installCheckHookOutput(root: string): Promise<{ claude: string; codex: string }> {
  const hook = async (file: string): Promise<Record<string, unknown>> => {
    const parsed: unknown = JSON.parse(await readFile(path.join(root, file), "utf8"));
    const groups =
      isRecord(parsed) && isRecord(parsed.hooks) ? parsed.hooks.UserPromptSubmit : undefined;
    const entries = isUnknownArray(groups)
      ? groups.flatMap((group) =>
          isRecord(group) && isUnknownArray(group.hooks) ? group.hooks : [],
        )
      : [];
    const found = entries.find(
      (entry): entry is Record<string, unknown> =>
        isRecord(entry) && entry.statusMessage === INSTALL_CHECK_HOOK,
    );
    if (found === undefined) throw new Error(`${file} has no install check hook`);
    return found;
  };
  const claudeHook = await hook(".claude/settings.json");
  const args = Array.isArray(claudeHook.args) ? claudeHook.args.map(String) : [];
  const claude = spawnSync(
    process.execPath,
    args.map((arg) => arg.replace(["$", "{CLAUDE_PROJECT_DIR}"].join(""), root)),
    { cwd: root, encoding: "utf8" },
  );
  const codexHook = await hook(".codex/hooks.json");
  const codex = spawnSync(String(codexHook.command), {
    cwd: root,
    encoding: "utf8",
    shell: true,
  });
  expect(claude.status, claude.stderr).toBe(0);
  expect(codex.status, codex.stderr).toBe(0);
  expect(claude.stderr).toBe("");
  expect(codex.stderr).toBe("");
  return { claude: claude.stdout.trim(), codex: codex.stdout.trim() };
}

async function shippedInstallCheckReminder(): Promise<string> {
  const parsed: unknown = JSON.parse(await readFile(SHIPPED_REMINDERS, "utf8"));
  if (!isRecord(parsed)) throw new Error("reminders.json is not an object");
  const message = parsed[INSTALL_CHECK_KEY];
  if (!isRecord(message)) throw new Error(`reminders.json has no ${INSTALL_CHECK_KEY} message`);
  return JSON.stringify(message);
}

let migrated10 = "";
let migrated11 = "";
let initialised = "";
let earlierMigration: Promise<EarlierMigration> | undefined;

beforeAll(async () => {
  migrated10 = await oldProject();
  await throughStep(migrated10, 10);
  migrated11 = await clone(migrated10);
  const installed = await stepIn(migrated11, 11);
  if (installed.code !== 0) throw new Error(`Step 11 failed: ${installed.output}`);
  initialised = await scratch("qfai-init-hooks-");
  await captureStdout(() => runInit({ dir: initialised, force: false, dryRun: false, yes: true }));
}, 300_000);

afterAll(async () => {
  for (const root of temporary) await removeTempTree(root);
});

describe("migration step 10: the managed .gitignore block", () => {
  // QFAI:AC-0004-0011-03
  // QFAI:EX-0004-0011-03
  it("resets a 1.x managed block and keeps every line below it in order", async () => {
    const root = await clone(migrated10);
    git(root, ["init", "-q"]);
    await writeLegacyIgnore(root);
    await put(root, ".qfai/evidence/decision/r.md", "record\n");
    const preview = await stepIn(root, 10, ["--dry-run"]);
    const result = await stepIn(root, 10);
    expect(result.code, result.output).toBe(0);
    const ignore = await readFile(path.join(root, ".gitignore"), "utf8");
    expect(ignore).not.toContain("!.qfai/evidence/");
    expect(ignore).toContain("\n!docs/keep.md\nnode_modules/\n");
    expect((await ensureRootGitignoreEntries(root, true, () => {})).copied).toEqual([]);
    expect(ignored(root, ".qfai/evidence/decision/r.md")).toBe(true);
    expect(section(result.output, "Operations")).toEqual([
      ".gitignore: reset the managed QFAI block",
    ]);
    expect(section(preview.output, "Operations")).toEqual(section(result.output, "Operations"));
    const again = await stepIn(root, 10);
    expect(again.code).toBe(0);
    expect(section(again.output, "Operations")).toEqual([]);
  });

  it("leaves another hard-linked name of the .gitignore as it was", async () => {
    const root = await clone(migrated10);
    await writeLegacyIgnore(root);
    const other = path.join(await scratch("qfai-migrate-hardlink-"), "shared.gitignore");
    await link(path.join(root, ".gitignore"), other);
    const before = await readFile(other, "utf8");
    const result = await stepIn(root, 10);
    expect(result.code, result.output).toBe(0);
    expect(await readFile(path.join(root, ".gitignore"), "utf8")).not.toContain("!.qfai/evidence/");
    expect(await readFile(other, "utf8")).toBe(before);
    expect((await stat(other)).nlink).toBe(1);
  });
});

describe("migration steps 11 and 12: the free-text entry", () => {
  // QFAI:AC-0004-0013-01
  // QFAI:EX-0004-0013-01
  // QFAI:EX-0004-0013-11
  it("installs the skills, host links and ignore lines, and leaves the entry points alone", async () => {
    const root = await clone(migrated10);
    await writeFile(path.join(root, "CLAUDE.md"), `${EARLIER_LINE}\n${CLAUDE_TEXT}`);
    const before = await entries(root);
    const preview = await stepIn(root, 11, ["--dry-run"]);
    expect(await entries(root)).toEqual(before);
    const result = await stepIn(root, 11);
    expect(result.code).toBe(0);
    expect(section(result.output, "Operations")).toEqual(section(preview.output, "Operations"));
    expect(section(result.output, "For a person")).toEqual([]);

    const ids = await shippedSkills();
    expect(ids).toEqual(expect.arrayContaining(["qfai-run", "qfai-maintain"]));
    for (const id of ids) {
      expect(await sameAsPackage(root, id), id).toBe(true);
      for (const dir of HOST_SKILL_DIRS) {
        const reached = await linkReaches(
          path.join(root, dir, id),
          path.join(root, ".qfai/assistant/skill", id),
        );
        expect(reached, `${dir}/${id}`).toBe(true);
      }
    }
    const steps = await shippedSteps();
    expect(steps).toEqual(expect.arrayContaining(["sdd-gate", "maintain-edit"]));
    for (const id of steps) {
      expect(await sameAsPackage(root, id, "step"), id).toBe(true);
      for (const dir of HOST_SKILL_DIRS) {
        expect(await lstat(path.join(root, dir, id)).catch(() => null), `${dir}/${id}`).toBeNull();
      }
    }
    expect(await readFile(path.join(root, "AGENTS.md"), "utf8")).toBe(AGENTS_TEXT);
    expect(await readFile(path.join(root, "CLAUDE.md"), "utf8")).toBe(
      `${EARLIER_LINE}\n${CLAUDE_TEXT}`,
    );
    const ignore = await readFile(path.join(root, ".gitignore"), "utf8");
    expect(ignore).toContain("!.qfai/assistant/**\n");
    expect(ignore).not.toContain("!.qfai/evidence/");
    expect(await lstat(path.join(root, ".qfai/evidence")).catch(() => null)).toBeNull();
    const outside = changedPaths(before, await entries(root)).filter(
      (file) => !STEP11_WRITE_SET.some((allowed) => file === allowed || file.startsWith(allowed)),
    );
    expect(outside).toEqual([]);
  });

  // QFAI:AC-0004-0013-01
  // QFAI:EX-0004-0013-02
  it("leaves an occupied link path for a person and a linked entry point alone", async () => {
    const occupied = await clone(migrated10);
    await mkdir(path.join(occupied, ".claude/skills/qfai-run"), { recursive: true });
    await writeFile(path.join(occupied, ".claude/skills/qfai-run/notes.md"), "ours\n");
    const first = await stepIn(occupied, 11);
    expect(first.code).toBe(3);
    expect(section(first.output, "For a person")).toEqual([
      expect.stringMatching(/^\.claude\/skills\/qfai-run: a directory the project wrote/),
    ]);
    expect(await readFile(path.join(occupied, ".claude/skills/qfai-run/notes.md"), "utf8")).toBe(
      "ours\n",
    );
    expect(await readFile(path.join(occupied, "AGENTS.md"), "utf8")).toBe(AGENTS_TEXT);

    const linked = await clone(migrated10);
    await rename(path.join(linked, "AGENTS.md"), path.join(linked, "shared-agents.md"));
    await symlink("shared-agents.md", path.join(linked, "AGENTS.md"), "file");
    const second = await stepIn(linked, 11);
    expect(second.code).toBe(0);
    expect(section(second.output, "For a person")).toEqual([]);
    expect(await readlink(path.join(linked, "AGENTS.md"))).toBe("shared-agents.md");
    expect(await readFile(path.join(linked, "shared-agents.md"), "utf8")).toBe(AGENTS_TEXT);
    expect(await readFile(path.join(linked, "CLAUDE.md"), "utf8")).toBe(CLAUDE_TEXT);
    expect(
      await linkReaches(
        path.join(linked, ".codex/skills/qfai-run"),
        path.join(linked, ".qfai/assistant/skill/qfai-run"),
      ),
    ).toBe(true);
  });

  // QFAI:AC-0004-0013-02
  // QFAI:EX-0004-0013-03
  // QFAI:EX-0004-0013-04
  it("replaces a customised shipped skill, its uncommitted edit included", async () => {
    const root = await clone(migrated10);
    const skill = path.join(root, ".qfai/assistant/skill/qfai-sdd/SKILL.md");
    await appendFile(skill, "\nA line the project added.\n");
    const result = await stepIn(root, 11);
    expect(result.code).toBe(0);
    const operations = section(result.output, "Operations");
    const replaced = operations.indexOf(
      ".qfai/assistant/skill/qfai-sdd: delete the project's copy",
    );
    const installed = operations.findIndex((line) =>
      line.startsWith(".qfai/assistant/skill/qfai-sdd/SKILL.md:"),
    );
    expect(replaced).toBeGreaterThanOrEqual(0);
    expect(replaced).toBeLessThan(installed);
    expect(await sameAsPackage(root, "qfai-sdd")).toBe(true);
    expect(await readFile(skill, "utf8")).not.toContain("A line the project added.");
    expect(await lstat(path.join(root, ".qfai/evidence")).catch(() => null)).toBeNull();
  });

  // QFAI:AC-0004-0013-03
  // QFAI:EX-0004-0013-05
  it("passes on a migrated project without writing, and every plan loads", async () => {
    const root = await clone(migrated11);
    const before = await fingerprint(root);
    const result = await stepIn(root, 12);
    expect(result.code).toBe(0);
    expect(result.output).toBe(CLEAN_REPORT);
    expect(await fingerprint(root)).toBe(before);
    expect(await lstat(path.join(root, ".qfai/run")).catch(() => null)).toBeNull();
    const loaded = await loadConfig(root);
    expect(readWorkflowMode(loaded.document)).toBe("active");
    expect(await allPlanRefusals(root)).toEqual([]);
  });

  // QFAI:AC-0004-0013-04
  // QFAI:EX-0004-0013-07
  // QFAI:EX-0004-0013-08
  it("names an invalid workflow mode and a plan step that is not installed", async () => {
    const paused = await clone(migrated11);
    await writeConfig(paused, (config) => {
      config.workflow = { mode: "paused" };
    });
    const before = await fingerprint(paused);
    const mode = await stepIn(paused, 12);
    expect(mode.code).toBe(3);
    expect(section(mode.output, "For a person")).toEqual([
      'invalid-mode: qfai.config.yaml: workflow.mode is "paused", not active, shadow or off',
    ]);
    expect(await fingerprint(paused)).toBe(before);

    const missing = await clone(migrated11);
    await rm(path.join(missing, ".qfai/assistant/step/sdd-triage"), { recursive: true });
    const before12 = await fingerprint(missing);
    const contract = await stepIn(missing, 12);
    expect(contract.code).toBe(3);
    expect(section(contract.output, "For a person")).toEqual([
      "plan-invalid: .qfai/assistant/step/sdd-triage/STEP.md: the repair-consistency plan runs this step and it is not installed",
    ]);
    expect(await fingerprint(missing)).toBe(before12);
  });

  // QFAI:AC-0004-0013-04
  // QFAI:EX-0004-0013-09
  it("names a lost ignore line or qfai-run link", async () => {
    const cases: Array<[string, (root: string) => Promise<void>, string]> = [
      [
        "gitignore",
        async (root) => {
          const file = path.join(root, ".gitignore");
          await writeFile(
            file,
            (await readFile(file, "utf8")).replace("!.qfai/assistant/**\n", ""),
          );
        },
        "gitignore: .gitignore: the QFAI managed block differs from the one the installed package writes",
      ],
      [
        "qfai-run-link",
        async (root) => {
          await rm(path.join(root, ".codex/skills/qfai-run"), { recursive: true, force: true });
        },
        "qfai-run-link: .codex/skills/qfai-run: no link here resolves to .qfai/assistant/skill/qfai-run/",
      ],
    ];
    for (const [name, damage, item] of cases) {
      const root = await clone(migrated11);
      await damage(root);
      const before = await fingerprint(root);
      const result = await stepIn(root, 12);
      expect(result.code, name).toBe(3);
      expect(section(result.output, "For a person"), name).toEqual([item]);
      expect(await fingerprint(root), name).toBe(before);
    }
  });

  // QFAI:AC-0004-0013-05
  // QFAI:EX-0004-0013-10
  it("changes nothing on a rerun and reports the same in a dry run", async () => {
    const root = await clone(migrated11);
    const before = await fingerprint(root);
    const again = await stepIn(root, 11);
    expect(again.code).toBe(0);
    expect(section(again.output, "Operations")).toEqual([]);
    const first = await stepIn(root, 12);
    const second = await stepIn(root, 12);
    const dry = await stepIn(root, 12, ["--dry-run"]);
    expect(second.output).toBe(first.output);
    expect(dry.output).toBe(first.output);
    expect(await fingerprint(root)).toBe(before);
  });

  // QFAI:AC-0004-0013-05
  // QFAI:EX-0004-0013-12
  it("refuses only before step 1", async () => {
    const old = await oldProject();
    const before = await fingerprint(old);
    for (const step of [11, 12]) {
      const result = await stepIn(old, step);
      expect(result.code).toBe(2);
      expect(result.errors).toContain(`Run step 1 before step ${step}.`);
    }
    expect(await fingerprint(old)).toBe(before);

    const fresh = await scratch("qfai-migrate-fresh-");
    await captureStdout(() => runInit({ dir: fresh, force: false, dryRun: false, yes: true }));
    for (const step of [11, 12]) {
      const result = await stepIn(fresh, step);
      expect(result.code, result.errors).not.toBe(2);
    }
  });

  // QFAI:AC-0004-0013-06
  // QFAI:EX-0004-0013-13
  it("ends the skill procedure by handing over to qfai-run", async () => {
    const skill = await readFile(
      path.join(SKILL_ASSETS, "qfai-migration-v1-to-v2/SKILL.md"),
      "utf8",
    );
    const prose = skill.replace(/\s+/g, " ");
    const markers = [
      "After step 10, run steps 11 and 12 in order, each with `--dry-run` followed by the real run",
      "Resolve every item step 12 lists",
      "run `npx qfai validate`",
      "Hand the project's first free-text change request to `qfai-run`",
    ];
    const positions = markers.map((marker) => prose.indexOf(marker));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  // QFAI:AC-0004-0013-01
  // QFAI:EX-0004-0013-18
  it("writes both hook files as qfai init does, and a dry run writes neither", async () => {
    const root = await clone(migrated10);
    for (const file of HOOK_FILES) expect(await textOrNull(root, file), file).toBeNull();
    const preview = await stepIn(root, 11, ["--dry-run"]);
    for (const file of HOOK_FILES) expect(await textOrNull(root, file), file).toBeNull();
    const result = await stepIn(root, 11);
    expect(result.code).toBe(0);
    expect(section(preview.output, "Operations")).toEqual(expect.arrayContaining(HOOK_WRITES));
    expect(section(result.output, "Operations")).toEqual(section(preview.output, "Operations"));
    expect(section(result.output, "Reminder hooks")).toEqual([
      TRUST_CODEX_HOOKS,
      `${REMINDERS}: write from the package`,
    ]);
    for (const file of HOOK_FILES) {
      expect(await textOrNull(root, file), file).toBe(await textOrNull(getInitAssetsDir(), file));
    }
  });

  // QFAI:AC-0004-0013-01
  // QFAI:EX-0004-0013-19
  it("merges into the project's settings and keeps a hook group the project edited", async () => {
    const template = await readFile(path.join(getInitAssetsDir(), ".claude/settings.json"), "utf8");
    const settings: unknown = JSON.parse(
      template.replace('"qfai-not-installed"', '"our-own-install-check"'),
    );
    if (!isRecord(settings) || !isRecord(settings.hooks)) throw new Error("no hooks in template");
    // The project lacks the turn-end check groups.
    settings.hooks = { UserPromptSubmit: settings.hooks.UserPromptSubmit };
    settings.permissions = { allow: ["Bash(ls)"] };
    const projectSettings = `${JSON.stringify(settings, null, 2)}\n`;

    const root = await clone(migrated10);
    await put(root, ".claude/settings.json", projectSettings);
    const byInit = await scratch("qfai-init-merge-");
    await put(byInit, ".claude/settings.json", projectSettings);
    await captureStdout(() => runInit({ dir: byInit, force: false, dryRun: false, yes: true }));

    const kept =
      'kept: .claude/settings.json hook group UserPromptSubmit "QFAI install check reminder" (edited here)';
    const first = await stepIn(root, 11);
    expect(first.code).toBe(0);
    expect(section(first.output, "Operations")).toContain(
      ".claude/settings.json: update (reminder hooks: Stop, SubagentStop; permission entries; existing settings kept)",
    );
    expect(section(first.output, "Reminder hooks")).toEqual([
      kept,
      TRUST_CODEX_HOOKS,
      `${REMINDERS}: write from the package`,
    ]);
    const merged = await readFile(path.join(root, ".claude/settings.json"), "utf8");
    expect(merged).toBe(await readFile(path.join(byInit, ".claude/settings.json"), "utf8"));
    expect(merged).toContain('"our-own-install-check"');
    expect(merged).toContain("QFAI turn-end check");
    expect(merged).toContain('"Bash(ls)"');

    const before = await fingerprint(root);
    const again = await stepIn(root, 11);
    expect(again.code).toBe(0);
    expect(section(again.output, "Operations")).toEqual([]);
    expect(section(again.output, "Reminder hooks")).toEqual([kept]);
    expect(await fingerprint(root)).toBe(before);
  });

  // QFAI:AC-0004-0013-01
  // QFAI:EX-0004-0013-20
  it("leaves a linked hook file for a person and still writes the other", async () => {
    const root = await clone(migrated10);
    const outside = path.join(await scratch("qfai-hooks-outside-"), "hooks.json");
    await writeFile(outside, "{}\n");
    await mkdir(path.join(root, ".codex"), { recursive: true });
    await symlink(outside, path.join(root, ".codex/hooks.json"), "file");
    const result = await stepIn(root, 11);
    expect(result.code).toBe(3);
    expect(section(result.output, "For a person")).toEqual([
      ".codex/hooks.json was left unchanged: it, or a directory above it, is a symbolic link or not a directory, so the reminder hooks are not wired up.",
    ]);
    expect(section(result.output, "Reminder hooks")).toEqual([
      `${REMINDERS}: write from the package`,
    ]);
    expect(await readlink(path.join(root, ".codex/hooks.json"))).toBe(outside);
    expect(await readFile(outside, "utf8")).toBe("{}\n");
    expect(await textOrNull(root, ".claude/settings.json")).toBe(
      await textOrNull(getInitAssetsDir(), ".claude/settings.json"),
    );
  });

  // QFAI:AC-0004-0013-01
  // QFAI:EX-0004-0013-21
  it("migrates a 1.x project in one run, the reminder hooks included", async () => {
    const root = await clone(migrated11);
    const checked = await stepIn(root, 12);
    expect(checked.code, checked.output).toBe(0);
    expect(await lstat(path.join(root, ".qfai/specs")).catch(() => null)).toBeNull();
    expect(
      await textOrNull(root, ".qfai/spec/02_business-flow/business-flow-0001/business-flow.md"),
    ).not.toBeNull();
    expect(await textOrNull(root, "tmp/qfai-migration/id-map.json")).not.toBeNull();
    expect(await sameAsPackage(root, "qfai-run")).toBe(true);
    for (const dir of HOST_SKILL_DIRS) {
      const link = path.join(root, dir, "qfai-run");
      expect(await linkReaches(link, path.join(root, ".qfai/assistant/skill/qfai-run")), dir).toBe(
        true,
      );
    }
    expect(await readFile(path.join(root, "AGENTS.md"), "utf8")).toBe(AGENTS_TEXT);
    expect(await readFile(path.join(root, ".gitignore"), "utf8")).toContain(
      "!.qfai/assistant/**\n",
    );
    for (const file of HOOK_FILES) {
      expect(await textOrNull(root, file), file).toBe(await textOrNull(getInitAssetsDir(), file));
    }
    expect(await textOrNull(root, REMINDERS)).toBe(await readFile(SHIPPED_REMINDERS, "utf8"));
    git(root, ["init", "-q"]);
    const printed = await installCheckHookOutput(root);
    const reminder = await shippedInstallCheckReminder();
    expect(printed).toEqual({ claude: reminder, codex: reminder });
  });
});

describe("migration step 11: the text the reminder hooks print", () => {
  // QFAI:AC-0004-0013-01
  // QFAI:EX-0004-0013-22
  it("brings reminders.json to the package's text, writes a missing one and refuses a link", async () => {
    const shipped = await readFile(SHIPPED_REMINDERS, "utf8");

    const absent = await clone(migrated10);
    await rm(path.join(absent, REMINDERS), { force: true });
    const created = await stepIn(absent, 11);
    expect(created.code, created.output).toBe(0);
    expect(section(created.output, "Operations")).toContain(`${REMINDERS}: write from the package`);
    expect(section(created.output, "Reminder hooks")).toContain(
      `${REMINDERS}: write from the package`,
    );
    expect(await textOrNull(absent, REMINDERS)).toBe(shipped);

    const differing = await clone(migrated10);
    await writeReminderText(differing, await remindersWithout(INSTALL_CHECK_KEY));
    const replaced = await stepIn(differing, 11);
    expect(replaced.code, replaced.output).toBe(0);
    expect(section(replaced.output, "Operations")).toContain(
      `${REMINDERS}: replace with the package's text`,
    );
    expect(section(replaced.output, "Reminder hooks")).toContain(
      `${REMINDERS}: replace with the package's text`,
    );
    expect(await textOrNull(differing, REMINDERS)).toBe(shipped);

    // A copy that differs only in line endings is the package's text.
    const crlf = await clone(migrated10);
    await writeReminderText(crlf, shipped.replace(/\r?\n/g, "\r\n"));
    const unchanged = await stepIn(crlf, 11);
    expect(unchanged.code, unchanged.output).toBe(0);
    expect(section(unchanged.output, "Operations").join("\n")).not.toContain(REMINDERS);

    const linked = await clone(migrated10);
    const elsewhere = await scratch("qfai-rules-elsewhere-");
    await writeFile(path.join(elsewhere, "reminders.json"), "{}\n");
    await rm(path.join(linked, ".agents"), { recursive: true, force: true });
    await mkdir(path.join(linked, ".agents"), { recursive: true });
    await symlink(elsewhere, path.join(linked, ".agents/rules"), "dir");
    const refused = await stepIn(linked, 11);
    expect(refused.code).toBe(3);
    expect(section(refused.output, "For a person")).toContain(
      `${REMINDERS} was left unchanged: it, or a directory above it, is a symbolic link or not a directory, so the reminder text is not refreshed.`,
    );
    expect(await readFile(path.join(elsewhere, "reminders.json"), "utf8")).toBe("{}\n");
  });
});

describe("migration steps 1 to 12 on a project an earlier 2.x release migrated", () => {
  function earlierRelease(): Promise<EarlierMigration> {
    earlierMigration ??= migratedByEarlierRelease();
    return earlierMigration;
  }

  // QFAI:AC-0004-0003-04
  // QFAI:EX-0004-0003-30
  it("finds no 1.x layout on a 2.0.0 migration and brings only the hooks and their text up to date", async () => {
    const { root } = await earlierRelease();
    // 2.0.0 kept its working state under the evidence tree, which no step reads.
    const state = path.join(root, "tmp/qfai-migration");
    const evidence = path.join(root, ".qfai/evidence/migration-spec-to-story");
    await mkdir(path.dirname(evidence), { recursive: true });
    await rename(state, evidence);
    const none = "no 1.x layout found under .qfai/spec (paths.specsDir=.qfai/spec)";
    const summaryNone = `Summary: ${none.replace("no 1.x layout found", "no 1.x layout was found")}. Check that this is where the specs live.`;
    try {
      for (const pass of [1, 2]) {
        const before = await entries(root);
        for (let step = 1; step <= 12; step += 1) {
          const preview = await stepIn(root, step, ["--dry-run"]);
          const result = await stepIn(root, step);
          expect(result.code, `pass ${pass} step ${step}: ${result.output}`).toBe(0);
          expect(result.output, `pass ${pass} step ${step}`).toBe(preview.output);
          if (step <= 10) {
            expect(result.output.split("\n").slice(0, 3), `step ${step}`).toEqual([
              none,
              "",
              "## Operations",
            ]);
            expect(result.output, `step ${step}`).not.toContain(ALREADY_DONE);
            expect(
              result.output.split("\n").filter((line) => line.startsWith("Summary")),
              `step ${step}`,
            ).toEqual(step === 10 ? [summaryNone] : []);
            const items = result.output.split("\n").filter((line) => line.startsWith("- "));
            expect(items, `step ${step}`).toEqual([]);
          } else {
            expect(result.output.startsWith("## Operations\n"), `step ${step}`).toBe(true);
          }
          if (step === 11 && pass === 1) {
            const operations = section(result.output, "Operations");
            expect(operations).toHaveLength(3);
            expect(operations[0]).toBe(HOOK_WRITES[0]);
            expect(operations[1]).toMatch(
              /^\.codex\/hooks\.json: update \(reminder hooks: .+; existing settings kept\)$/,
            );
            expect(operations.slice(2)).toEqual([`${REMINDERS}: replace with the package's text`]);
            expect(section(result.output, "Reminder hooks")).toEqual([
              TRUST_CODEX_HOOKS,
              `${REMINDERS}: replace with the package's text`,
            ]);
          }
          if (step === 11 && pass === 2) {
            expect(section(result.output, "Operations")).toEqual([]);
            expect(section(result.output, "Reminder hooks")).toEqual([]);
          }
        }
        const changed = changedPaths(before, await entries(root));
        expect(changed, `pass ${pass}`).toEqual(pass === 1 ? [REMINDERS, ...HOOK_FILES] : []);
      }
      expect(await textOrNull(root, ".claude/settings.json")).toBe(
        await textOrNull(getInitAssetsDir(), ".claude/settings.json"),
      );
      // The Codex file keeps the group 2.0.0 wrote and gains this release's after it.
      const codexHooks = async (file: string): Promise<Record<string, unknown>> => {
        const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
        if (!isRecord(parsed) || !isRecord(parsed.hooks)) throw new Error(`no hooks in ${file}`);
        return parsed.hooks;
      };
      const promptGroups = (hooks: Record<string, unknown>): unknown[] =>
        isUnknownArray(hooks.UserPromptSubmit) ? hooks.UserPromptSubmit : [];
      const shippedCodex = await codexHooks(path.join(getInitAssetsDir(), ".codex/hooks.json"));
      expect(await codexHooks(path.join(root, ".codex/hooks.json"))).toEqual({
        ...shippedCodex,
        UserPromptSubmit: [
          ...promptGroups(await codexHooks(EARLIER_CODEX_HOOKS)),
          ...promptGroups(shippedCodex),
        ],
      });
      expect(await textOrNull(root, REMINDERS)).toBe(await readFile(SHIPPED_REMINDERS, "utf8"));

      git(root, ["init", "-q"]);
      const printed = await installCheckHookOutput(root);
      const reminder = await shippedInstallCheckReminder();
      expect(printed.claude).toBe(reminder);
      expect(printed.codex).toBe(reminder);
    } finally {
      await rename(evidence, state);
    }
  }, 300_000);

  // QFAI:AC-0004-0003-04
  // QFAI:EX-0004-0003-31
  it("never reads a 1.x project or a stopped migration as finished", async () => {
    const { afterStep7 } = await earlierRelease();
    const stopped = await clone(afterStep7);
    await rm(path.join(stopped, ".qfai/spec/spec-0002"), { recursive: true });
    const cases: Array<[string, string, number, number]> = [
      ["stopped after step 7", stopped, 8, 3],
      ["1.x", await oldProject(), 1, 0],
    ];
    for (const [name, root, step, code] of cases) {
      const preview = await stepIn(root, step, ["--dry-run"]);
      const result = await stepIn(root, step);
      for (const run of [preview, result]) expect(run.output, name).not.toContain(ALREADY_DONE);
      expect(result.code, name).toBe(code);
      expect(section(result.output, "Operations"), name).toEqual(
        section(preview.output, "Operations"),
      );
      expect(section(result.output, "Operations").length, name).toBeGreaterThan(0);
    }
    expect(await readFile(path.join(stopped, "tests/integration/order.test.ts"), "utf8")).toContain(
      ["QFAI", "EX-0001-0001-03"].join(":"),
    );
  }, 300_000);

  // QFAI:AC-0004-0003-04
  // QFAI:EX-0004-0003-32
  it("reads a finished migration as finished whatever plan.yaml now says", async () => {
    // The finished tree itself, not a copy: on Windows a copy turns each host
    // directory link into a file link, which step 9 then has to repair.
    const { root } = await earlierRelease();
    const plan = path.join(root, "tmp/qfai-migration/plan.yaml");
    const original = await readFile(plan, "utf8");
    const variants: Array<[string, () => Promise<void>]> = [
      ["rewritten", () => writeFile(plan, "flows: []\nrules: []\n")],
      ["removed", () => rm(plan)],
    ];
    try {
      for (const [name, change] of variants) {
        await change();
        const before = await fingerprint(root);
        for (let step = 1; step <= 10; step += 1) {
          const preview = await stepIn(root, step, ["--dry-run"]);
          const result = await stepIn(root, step);
          expect(result.code, `${name} step ${step}: ${result.output}${result.errors}`).toBe(0);
          expect(result.output, `${name} step ${step}`).toBe(preview.output);
          expect(result.output.split("\n")[0], `${name} step ${step}`).toBe(VERDICT_DONE);
          expect(result.output.endsWith(`\n${ALREADY_DONE}\n`), `${name} step ${step}`).toBe(true);
        }
        expect(await fingerprint(root), name).toBe(before);
      }
    } finally {
      await writeFile(plan, original);
    }
  }, 300_000);

  // QFAI:AC-0004-0003-04
  // QFAI:EX-0004-0003-35
  it("needs no plan.yaml once no spec pack is left, and still refuses one while a pack is left", async () => {
    const { afterStep7 } = await earlierRelease();
    const plan = "tmp/qfai-migration/plan.yaml";
    const unsettled = await clone(afterStep7);
    await rm(path.join(unsettled, ".qfai/spec/spec-0002"), { recursive: true });
    const rewritten = await clone(unsettled);
    await put(rewritten, plan, "flows: []\nrules: []\n");
    const removed = await clone(unsettled);
    await rm(path.join(removed, plan));
    const packLeft = await clone(afterStep7);
    await rm(path.join(packLeft, plan));

    const beforePack = await entries(packLeft);
    const refused = await stepIn(packLeft, 4);
    expect(refused.code, refused.output).toBe(2);
    expect(refused.errors).toContain("plan.yaml");
    expect(changedPaths(beforePack, await entries(packLeft))).toEqual([]);

    for (const [name, root] of [
      ["rewritten", rewritten],
      ["removed", removed],
    ] as const) {
      for (const step of [4, 7]) {
        for (const args of [["--dry-run"], []]) {
          const label = `${name} step ${step} ${args.join(" ")}`.trimEnd();
          const before = await entries(root);
          const result = await stepIn(root, step, args);
          expect(result.code, `${label}: ${result.errors}`).toBe(0);
          expect(result.output, label).not.toContain(ALREADY_DONE);
          const headings = [...result.output.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
          expect(headings, label).toContain("Operations");
          for (const heading of headings) {
            expect(result.output, `${label}: ${heading}`).toContain(`## ${heading}\nnone\n`);
          }
          expect(changedPaths(before, await entries(root)), label).toEqual([]);
        }
      }
      const eight = await stepIn(root, 8);
      expect(eight.output, name).not.toContain(ALREADY_DONE);
      expect(section(eight.output, "Operations").length, name).toBeGreaterThan(0);
    }
  }, 300_000);

  // QFAI:AC-0004-0003-08
  // QFAI:EX-0004-0003-44
  it("opens a stopped migration with the found line in steps 4, 5 and 7 and never with the already-migrated line", async () => {
    const { afterStep7 } = await earlierRelease();
    const unsettled = await clone(afterStep7);
    await rm(path.join(unsettled, ".qfai/spec/spec-0002"), { recursive: true });
    for (const step of [4, 5, 7]) {
      for (const args of [["--dry-run"], []]) {
        const label = `step ${step} ${args.join(" ")}`.trimEnd();
        const result = await stepIn(unsettled, step, args);
        expect(result.code, `${label}: ${result.errors}`).toBe(0);
        expect(result.output.split("\n").slice(0, 3), label).toEqual([
          VERDICT_FOUND,
          "",
          "## Operations",
        ]);
        expect(result.output, label).not.toContain(ALREADY_DONE);
        for (const heading of [...result.output.matchAll(/^## (.+)$/gm)].map((m) => m[1])) {
          expect(result.output, `${label}: ${heading}`).toContain(`## ${heading}\nnone\n`);
        }
      }
    }
  }, 300_000);
});

describe("migration steps 1 to 12 on a project holding a retired configuration key", () => {
  // QFAI:AC-0004-0004-03
  it("removes the retired traceability keys and runs past the retired-key config issues", async () => {
    const root = await oldProject();
    expect((await loadConfig(root)).issues).toEqual([]);
    await writeConfig(root, (config) => {
      const validation = isRecord(config.validation) ? config.validation : {};
      const traceability = isRecord(validation.traceability) ? validation.traceability : {};
      traceability.scMustHaveTest = true;
      traceability.unknownContractIdSeverity = "warning";
      validation.traceability = traceability;
      config.validation = validation;
      config.prototyping = { primarySpecId: "spec-0001" };
    });
    const retired = (await loadConfig(root)).issues.filter((issue) =>
      issue.message.includes("is retired"),
    );
    expect(retired).toHaveLength(3);

    const result = await stepIn(root, 1);

    expect(result.code, result.errors).toBe(0);
    const operations = section(result.output, "Operations");
    for (const key of ["scMustHaveTest", "unknownContractIdSeverity"]) {
      expect(
        operations.some((line) => line.includes(key)),
        `${key} in ${operations.join(" | ")}`,
      ).toBe(true);
    }
    const config: unknown = parseYaml(await readFile(path.join(root, "qfai.config.yaml"), "utf8"));
    expect(config).not.toHaveProperty(["validation", "traceability", "scMustHaveTest"]);
    expect(config).not.toHaveProperty(["validation", "traceability", "unknownContractIdSeverity"]);
    expect(config).toHaveProperty(["prototyping", "primarySpecId"], "spec-0001");
  });

  // QFAI:EX-0004-0003-34
  it("runs steps 1 to 3 past primarySpecId and lists it for a person at step 3", async () => {
    const root = await oldProject();
    await writeConfig(root, (config) => {
      config.prototyping = { primarySpecId: "spec-0001" };
    });
    expect((await loadConfig(root)).issues.map((issue) => issue.message)).toEqual([
      expect.stringContaining("prototyping.primarySpecId"),
    ]);
    for (const step of [1, 2]) {
      const result = await stepIn(root, step);
      expect(result.code, `step ${step}: ${result.errors}`).not.toBe(2);
    }
    const third = await stepIn(root, 3);
    expect(third.code, third.errors).toBe(3);
    const items = section(third.output, "For a person");
    expect(
      items.some(
        (item) => item.includes("prototyping.primarySpecId") && item.includes("spec-0001"),
      ),
      items.join(" | "),
    ).toBe(true);
  }, 300_000);

  // QFAI:EX-0004-0003-34
  it("refuses steps 4 to 12 naming primarySpecId and writes nothing but the report", async () => {
    const root = await oldProject();
    await throughStep(root, 3);
    const control = await stepIn(root, 4, ["--dry-run"]);
    expect(control.code, control.errors).not.toBe(2);
    await writeConfig(root, (config) => {
      config.prototyping = { primarySpecId: "spec-0001" };
    });
    for (let step = 4; step <= 12; step += 1) {
      const before = await entries(root);
      const result = await stepIn(root, step);
      expect(result.code, `step ${step}: ${result.output}`).toBe(2);
      expect(result.errors, `step ${step}`).toContain("prototyping.primarySpecId");
      expect(changedPaths(before, await entries(root)), `step ${step}`).toEqual([]);
    }
  }, 300_000);
});

/** The twelve 1.x paths step 12 looks for: a line that names it, and the label the item prints. */
const OLD_PATH_LINES: ReadonlyArray<readonly [line: string, label: string]> = [
  [".qfai/specs/", ".qfai/specs"],
  [".qfai/contracts/", ".qfai/contracts"],
  [".qfai/prototypes/", ".qfai/prototypes"],
  [".qfai/assistant/skills/", ".qfai/assistant/skills"],
  [".qfai/assistant/agents/", ".qfai/assistant/agents"],
  [".qfai/assistant/prompts/", ".qfai/assistant/prompts"],
  [".qfai/evidence/decisions/", ".qfai/evidence/decisions"],
  [".qfai/report/specs-coverage/", ".qfai/report/specs-coverage"],
  ["_policies/", "_policies/"],
  ["spec-0001", "spec-NNNN"],
  ["assistant/instructions/", "assistant/instructions"],
  ["01_Spec.md", "01_Spec.md"],
];

/** Lines that look like a 1.x path and are not one. */
const NEAR_MISSES = [
  ".qfai/spec/01_policy/objective.md",
  ".qfai/assistant/skill/qfai-sdd/SKILL.md",
  "aspec-0001",
  "spec-00012",
  "qfai-spec-0001",
  "spec-abcd",
  "spec-0001-x",
  "spec-0001_x",
  "security_policies/",
];

type Seed = Record<string, string | Uint8Array | null>;

/** `total` lines, numbered from 1: filler everywhere but at the lines `named` gives. */
function linesWith(total: number, named: Record<number, string>, eol = "\n"): string {
  const lines = Array.from({ length: total }, (_, at) => named[at + 1] ?? `Filler line ${at + 1}.`);
  return `${lines.join(eol)}${eol}`;
}

/** The item step 12 prints for one line of a project file. */
function oldPathItem(file: string, line: number, ...labels: string[]): string {
  const paths = labels.map((label) => `\`${label}\``).join(", ");
  return `old-path: ${file}:${line}: still names 1.x paths: ${paths}`;
}

/**
 * A copy of `source` that is a git repository whose index holds exactly the files of `seed`,
 * nothing committed. A `null` value stands for a file the copy already holds.
 */
async function indexedProject(source: string, seed: Seed): Promise<string> {
  const root = await clone(source);
  git(root, ["init", "-q"]);
  for (const [file, content] of Object.entries(seed)) {
    if (content !== null) await put(root, file, content);
  }
  git(root, ["add", "-f", "--", ...Object.keys(seed)]);
  return root;
}

/** Writes a symbolic link and records it in the index as one, whatever a checkout would write. */
async function indexLink(
  root: string,
  link: string,
  target: string,
  type: "file" | "dir",
): Promise<void> {
  await mkdir(path.dirname(path.join(root, link)), { recursive: true });
  await symlink(target, path.join(root, link), type);
  indexLinkEntry(root, link, target);
}

/** Records `link` in the index as a symbolic link to `target`, whatever the working tree holds. */
function indexLinkEntry(root: string, link: string, target: string): void {
  const blob = spawnSync("git", ["hash-object", "-w", "--stdin"], {
    cwd: root,
    encoding: "utf8",
    input: target,
  });
  if (blob.status !== 0) throw new Error(`git hash-object: ${blob.stderr}`);
  git(root, ["update-index", "--add", "--cacheinfo", `120000,${blob.stdout.trim()},${link}`]);
}

/** Runs step 12 and holds that it wrote no file and created no run. */
async function checkedStep12(root: string, args: string[] = []): Promise<Run> {
  const before = await fingerprint(root);
  const result = await stepIn(root, 12, args);
  expect(await fingerprint(root), "step 12 changed a file").toBe(before);
  expect(await lstat(path.join(root, ".qfai/run")).catch(() => null)).toBeNull();
  return result;
}

function scanned(count: number): string[] {
  return [`files checked for 1.x paths: ${count}`];
}

/** The rows of every Markdown table in `text`, as trimmed cells, one block per table. */
function tableBlocks(text: string): string[][][] {
  const blocks: string[][][] = [];
  let current: string[][] = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("|")) {
      current.push(
        line
          .replace(/^\||\|\s*$/g, "")
          .split("|")
          .map((cell) => cell.trim()),
      );
    } else if (current.length > 0) {
      blocks.push(current);
      current = [];
    }
  }
  if (current.length > 0) blocks.push(current);
  return blocks;
}

/** The position of each marker in `prose`, each searched for after the one before it. */
function markerPositions(prose: string, markers: readonly string[]): number[] {
  const found: number[] = [];
  const text = prose.toLowerCase();
  let from = 0;
  for (const marker of markers) {
    const at = text.indexOf(marker.toLowerCase(), from);
    found.push(at);
    if (at >= 0) from = at + marker.length;
  }
  return found;
}

/** Each 1.x path the guide's table names, and what its row gives as where the content is now. */
const GUIDE_TABLE: ReadonlyArray<readonly [oldPath: string, now: readonly string[]]> = [
  [".qfai/specs", ["`.qfai/spec`"]],
  [".qfai/contracts", ["`.qfai/spec/03_contract`"]],
  [".qfai/prototypes", ["`.qfai/prototype`"]],
  [".qfai/assistant/skills", ["`.qfai/assistant/skill`", "`.qfai/assistant/skill.local`"]],
  [".qfai/assistant/agents", ["`.qfai/assistant/agent`"]],
  [".qfai/assistant/prompts", ["`.qfai/assistant/prompt`"]],
  [".qfai/evidence/decisions", ["Not moved"]],
  [".qfai/report/specs-coverage", ["`.qfai/report/spec-coverage`"]],
  [
    "_policies/",
    [
      "`.qfai/spec/01_policy/`",
      "`objective.md`",
      "`initiative.md`",
      "`glossary.md`",
      "`constraint.md`",
      "`.qfai/spec/03_contract/contracts.md`",
      "`.qfai/spec/02_business-flow/`",
      "kept in git history only",
    ],
  ],
  [
    "spec-NNNN",
    [
      "`business-flow-NNNN/`",
      "`user-story-NNNN-NNNN/`",
      "`.qfai/spec/02_business-flow/`",
      "`tmp/qfai-migration/id-map.json`",
    ],
  ],
  ["01_Spec.md", ["Kept in git history only"]],
  [
    "assistant/instructions",
    ["`.qfai/assistant/rule/`", "`.qfai/spec/01_policy/`", "`.qfai/spec/03_contract/tech.md`"],
  ],
];

describe("migration step 12: project files that still name a 1.x path", () => {
  // QFAI:AC-0004-0042-01
  // QFAI:EX-0004-0042-01
  it("lists each line that names 1.x paths, in file order and line order, whatever the line ending", async () => {
    const root = await indexedProject(migrated11, {
      ".agents/skills/intake/SKILL.md": linesWith(12, {
        7: "Read `.qfai/specs/_policies/01_Objective.md` first",
        12: "Open .qfai/specs/spec-0003/01_Spec.md",
      }),
      ".github/agents/reviewer.md": linesWith(
        6,
        { 4: "Follow .qfai/assistant/instructions/test-layers.md" },
        "\r\n",
      ),
    });
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(3);
    expect(section(result.output, "For a person")).toEqual([
      oldPathItem(".agents/skills/intake/SKILL.md", 7, ".qfai/specs", "_policies/"),
      oldPathItem(".agents/skills/intake/SKILL.md", 12, ".qfai/specs", "spec-NNNN", "01_Spec.md"),
      oldPathItem(".github/agents/reviewer.md", 4, "assistant/instructions"),
    ]);
    expect(section(result.output, "Files scanned")).toEqual(scanned(2));
  });

  // QFAI:AC-0004-0042-01
  // QFAI:EX-0004-0042-02
  it("names each of the twelve 1.x paths, and only the one a line holds", async () => {
    const named = Object.fromEntries(OLD_PATH_LINES.map(([line], at) => [at + 1, line]));
    const root = await indexedProject(migrated11, {
      "docs/paths.md": linesWith(OLD_PATH_LINES.length, named),
    });
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(3);
    expect(section(result.output, "For a person")).toEqual(
      OLD_PATH_LINES.map(([, label], at) => oldPathItem("docs/paths.md", at + 1, label)),
    );
  });

  // QFAI:AC-0004-0042-01
  // QFAI:EX-0004-0042-03
  it("reads a line that only looks like a 1.x path as no 1.x path", async () => {
    const named = Object.fromEntries(NEAR_MISSES.map((line, at) => [at + 1, line]));
    const root = await indexedProject(migrated11, {
      "docs/near.md": linesWith(NEAR_MISSES.length, named),
    });
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(0);
    expect(section(result.output, "For a person")).toEqual([]);
    expect(section(result.output, "Files scanned")).toEqual(scanned(1));
  });

  // QFAI:AC-0004-0042-01
  // QFAI:EX-0004-0042-13
  it("prints a name as git stores it, neither quoted nor escaped", async () => {
    const file = "docs/my notes é.md";
    const root = await indexedProject(migrated11, {
      [file]: linesWith(2, { 2: "Open .qfai/specs" }),
    });
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(3);
    expect(section(result.output, "For a person")).toEqual([oldPathItem(file, 2, ".qfai/specs")]);
  });

  // QFAI:AC-0004-0042-02
  // QFAI:EX-0004-0042-04
  it("leaves out the QFAI tree, the init-written copilot file and the files it does not own", async () => {
    const copilot = `${await readFile(
      path.join(initialised, ".github/copilot-instructions.md"),
      "utf8",
    )}\nRead .qfai/specs\n`;
    const old = "| DEC-0001 | Read .qfai/specs/spec-0001/07_Decisions.md |\n";
    const root = await indexedProject(migrated11, {
      ".qfai/spec/decisions.md": old,
      ".qfai/assistant/skill/qfai-sdd/SKILL.md": old,
      ".qfai/assistant/skill.local/mine/SKILL.md": old,
      ".github/copilot-instructions.md": copilot,
      "qfai.config.yaml": null,
      "README.md": "# Project\n",
    });
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(0);
    expect(section(result.output, "For a person")).toEqual([]);
    expect(section(result.output, "Files scanned")).toEqual(scanned(2));
  });

  // QFAI:AC-0004-0042-02
  // QFAI:EX-0004-0042-05
  it("lists a file a link leads to once, under its own path, and never a link", async () => {
    const root = await indexedProject(migrated11, {
      ".agents/skills/intake/SKILL.md": linesWith(3, { 3: "Read .qfai/specs" }),
    });
    await indexLink(root, ".claude/skills/intake", "../../.agents/skills/intake", "dir");
    await indexLink(root, "docs/intake.md", "../.agents/skills/intake/SKILL.md", "file");
    // A checkout that cannot make links writes a regular file for a link the index records.
    await put(root, "docs/copy.md", "Read .qfai/specs\n");
    indexLinkEntry(root, "docs/copy.md", "../.agents/skills/intake/SKILL.md");
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(3);
    expect(section(result.output, "For a person")).toEqual([
      oldPathItem(".agents/skills/intake/SKILL.md", 3, ".qfai/specs"),
    ]);
    expect(section(result.output, "Files scanned")).toEqual(scanned(1));
  });

  // QFAI:AC-0004-0042-02
  // QFAI:EX-0004-0042-06
  it("leaves out a binary file, a file gone from the working tree and a file git does not track", async () => {
    const root = await indexedProject(migrated11, {
      "assets/blob.bin": Buffer.concat([Buffer.from([0]), Buffer.from(".qfai/specs\n")]),
      "docs/old.md": "Read .qfai/specs\n",
    });
    await rm(path.join(root, "docs/old.md"));
    await put(root, "docs/draft.md", "Read .qfai/specs\n");
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(0);
    expect(section(result.output, "For a person")).toEqual([]);
    expect(section(result.output, "Files scanned")).toEqual(scanned(0));
  });

  // QFAI:AC-0004-0042-06
  // QFAI:EX-0004-0042-15
  it("names a text file past 16 MiB as not checked and leaves out a binary file past it", async () => {
    const huge = Buffer.alloc(16 * 1024 * 1024 + 1, "a");
    huge.write("Read .qfai/specs\n", 0);
    const blob = Buffer.alloc(16 * 1024 * 1024 + 1, "a");
    blob.write("\u0000.qfai/specs\n", 0);
    const root = await indexedProject(migrated11, {
      "docs/huge.md": huge,
      "assets/blob.bin": blob,
      "README.md": "# Project\n",
    });
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(0);
    expect(section(result.output, "For a person")).toEqual([]);
    expect(section(result.output, "Files scanned")).toEqual([
      ...scanned(1),
      "not checked for 1.x paths, larger than 16 MiB: docs/huge.md",
    ]);
  });

  // QFAI:AC-0004-0042-06
  // QFAI:EX-0004-0042-17
  // A file mode does not deny Windows or the root account a read.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "names a tracked file it cannot read as not checked and exits 0",
    async () => {
      const root = await indexedProject(migrated11, {
        "docs/secret.md": "Read .qfai/specs\n",
        "README.md": "# Project\n",
      });
      const secret = path.join(root, "docs/secret.md");
      const before = await fingerprint(root);
      await chmod(secret, 0o000);
      let result: Run;
      try {
        result = await stepIn(root, 12);
      } finally {
        await chmod(secret, 0o644);
      }
      expect(await fingerprint(root), "step 12 changed a file").toBe(before);
      expect(result.code, result.output).toBe(0);
      expect(section(result.output, "For a person")).toEqual([]);
      expect(section(result.output, "Files scanned")).toEqual([
        ...scanned(1),
        "not checked for 1.x paths, could not be read: docs/secret.md",
      ]);
    },
  );

  // QFAI:AC-0004-0042-02
  // QFAI:EX-0004-0042-12
  it("leaves out a submodule and an indexed file that is a directory in the working tree", async () => {
    const root = await indexedProject(migrated11, { "docs/dir.md": "placeholder\n" });
    git(root, ["update-index", "--add", "--cacheinfo", `160000,${"1".repeat(40)},vendor/lib`]);
    await rm(path.join(root, "docs/dir.md"));
    await put(root, "docs/dir.md/inner.md", "Read .qfai/specs\n");
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(0);
    expect(section(result.output, "For a person")).toEqual([]);
    expect(section(result.output, "Files scanned")).toEqual(scanned(0));
  });

  // QFAI:AC-0004-0042-02
  // QFAI:EX-0004-0042-16
  it("leaves out a tracked file whose directory resolves outside the project", async () => {
    const root = await indexedProject(migrated11, {
      "docs/outside/notes.md": "placeholder\n",
      "README.md": "# Project\n",
    });
    const outside = await scratch("qfai-step12-outside-");
    await writeFile(path.join(outside, "notes.md"), "Read .qfai/specs\n");
    await rm(path.join(root, "docs/outside"), { recursive: true });
    await symlink(outside, path.join(root, "docs/outside"), "junction");
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(0);
    expect(section(result.output, "For a person")).toEqual([]);
    expect(section(result.output, "Files scanned")).toEqual(scanned(1));
  });

  // QFAI:AC-0004-0042-02
  // QFAI:EX-0004-0042-14
  it("leaves out the configured spec and contract directories", async () => {
    const configured = await clone(migrated11);
    await writeConfig(configured, (config) => {
      const paths = isRecord(config.paths) ? config.paths : {};
      config.paths = { ...paths, specsDir: "docs/spec", contractsDir: "docs/contract" };
    });
    const root = await indexedProject(configured, {
      "docs/spec/decisions.md": "| DEC-0001 | Read .qfai/specs/spec-0001/07_Decisions.md |\n",
      "docs/contract/cli/cli-0001-tool.md": "Follows spec-0001\n",
    });
    const result = await checkedStep12(root);
    expect(result.code, result.output).toBe(0);
    expect(section(result.output, "For a person")).toEqual([]);
    expect(section(result.output, "Files scanned")).toEqual(scanned(0));
  });

  // QFAI:AC-0004-0042-03
  // QFAI:EX-0004-0042-07
  it("says how many files it checked when it finds nothing, in a dry run too", async () => {
    const root = await indexedProject(migrated11, {
      "README.md": "# Project\n",
      "qfai.config.yaml": null,
      ".gitignore": null,
      ".qfai/spec/decisions.md": "# Decisions\n",
    });
    await indexLink(root, "docs/link.md", "../README.md", "file");
    const real = await checkedStep12(root);
    const dry = await checkedStep12(root, ["--dry-run"]);
    for (const result of [real, dry]) {
      expect(result.code, result.output).toBe(0);
      expect(section(result.output, "Files scanned")).toEqual(scanned(3));
      expect(section(result.output, "For a person")).toEqual([]);
      const headings = result.output.split("\n").filter((line) => line.startsWith("## "));
      expect(headings).toEqual(["## Operations", "## Files scanned", "## For a person"]);
    }
    expect(dry.output).toBe(real.output);
  });

  // QFAI:AC-0004-0042-03
  // QFAI:EX-0004-0042-08
  it("says that a project outside git was not checked, and lists nothing for it", async () => {
    const root = await clone(migrated11);
    await put(root, "docs/old.md", "Read .qfai/specs\n");
    const real = await checkedStep12(root);
    const dry = await checkedStep12(root, ["--dry-run"]);
    for (const result of [real, dry]) {
      expect(result.code, result.output).toBe(0);
      expect(section(result.output, "Files scanned")).toEqual([
        "not checked: the project is not a git repository",
      ]);
      expect(section(result.output, "For a person")).toEqual([]);
    }
    expect(dry.output).toBe(real.output);
  });

  // QFAI:AC-0004-0042-05
  // QFAI:EX-0004-0042-11
  it("fails with git's message when git cannot read the index, and does not call it no repository", async () => {
    const root = await indexedProject(migrated11, { "README.md": "# Project\n" });
    await writeFile(path.join(root, ".git/index"), "not an index\n");
    // A failure no step handles ends the script with exit 1, so a thrown error reads as that.
    const before = await fingerprint(root);
    const result = await stepIn(root, 12).catch((error: unknown): Run => ({
      code: 1,
      output: "",
      errors: String(error),
    }));
    expect(await fingerprint(root)).toBe(before);
    expect(result.code, result.output).toBe(2);
    expect(result.errors).toMatch(/index/i);
    expect(result.errors).not.toMatch(/not a git repository/i);
    expect(result.output).not.toContain("## Files scanned");
    expect(result.output).not.toContain("not checked");
  });

  // QFAI:AC-0004-0042-04
  // QFAI:EX-0004-0042-09
  it("tells in the guide what the migration leaves alone and what each 1.x path is now", async () => {
    const guide = await readFile(
      path.join(SKILL_ASSETS, "qfai-migration-v1-to-v2/references/migration-guide.md"),
      "utf8",
    );
    const prose = guide.replace(/\s+/g, " ");
    const markers = [
      "does not rewrite a skill, agent or document the project wrote",
      "step 12 lists each line of a tracked file that names a 1.x path",
      "`old-path`",
      "configured spec and contract directories",
      "`.github/copilot-instructions.md`",
      "a symbolic link",
      "a file git does not track",
      "`.qfai/assistant/skill.local/`",
      "by hand",
    ];
    const positions = markerPositions(prose, markers);
    expect(
      markers.filter((_, at) => (positions[at] ?? -1) < 0),
      "markers the guide lacks, in this order",
    ).toEqual([]);
    expect(prose).toContain(
      "deletes every 1.x file that has no destination, an untracked file and an uncommitted edit included",
    );
    expect(prose).toContain("Only what git history holds can be recovered");

    const firstCell = (cells: string[], oldPath: string): boolean =>
      (cells[0] ?? "").includes(`\`${oldPath}\``);
    const table = tableBlocks(guide).find((rows) =>
      GUIDE_TABLE.every(([oldPath]) => rows.some((cells) => firstCell(cells, oldPath))),
    );
    expect(table, "one table that gives each of the twelve 1.x paths").toBeDefined();
    for (const [oldPath, now] of GUIDE_TABLE) {
      const row = (table ?? []).find((cells) => firstCell(cells, oldPath)) ?? [];
      const where = row.slice(1).join(" | ");
      for (const fragment of now) expect(where, `${oldPath} -> ${fragment}`).toContain(fragment);
    }
    // The skills directory is given together with its project-local sibling, on the old side.
    const skillsRow = (table ?? []).find((cells) => firstCell(cells, ".qfai/assistant/skills"));
    expect((skillsRow ?? []).join(" | ")).toContain("`.qfai/assistant/skills.local`");
  });

  // QFAI:AC-0004-0042-04
  // QFAI:EX-0004-0042-10
  it("tells the AI in SKILL.md to resolve each old-path item with the person who wrote the file", async () => {
    const skill = await readFile(
      path.join(SKILL_ASSETS, "qfai-migration-v1-to-v2/SKILL.md"),
      "utf8",
    );
    const prose = skill.replace(/\s+/g, " ");
    const markers = [
      "Resolve every item step 12 lists",
      "`old-path`",
      "with the person who wrote the file",
      "rewording the line so that it no longer names the old path",
      "2.x path",
      "table",
      "Rerun step 12 until it exits 0",
    ];
    const positions = markerPositions(prose, markers);
    expect(
      markers.filter((_, at) => (positions[at] ?? -1) < 0),
      "markers SKILL.md lacks, in this order",
    ).toEqual([]);
  });
});
