/** Init updates shipped readers while preserving the project's own host settings. */

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { runInit } from "../helpers/legacyInit.js";
import {
  keptHookGroupNote,
  planReminderHooks,
  writeReminderHooks,
} from "../../src/core/init/reminderHooks.js";
import {
  CLAUDE_SETTINGS_RELATIVE_PATH,
  INSTALL_CHECK_HOOK_MARKER,
} from "../../src/core/claudeCodeHooks.js";
import { captureStderr } from "../helpers/stderr.js";
import { captureStdout } from "../helpers/stdout.js";
import { removeTempTree } from "../helpers/tempTree.js";
import { expectNoEmbeddedReminderText } from "../helpers/reminderAssertions.js";

const SETTINGS = path.join(".claude", "settings.json");

// tests/cli/<this file> -> tests -> packages/qfai
const assetsRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "assets",
  "init",
);

/** The groups under one hook event. */
function readHookGroups(settings: unknown, event = "UserPromptSubmit"): unknown[] {
  const hooks: unknown =
    typeof settings === "object" && settings !== null ? Reflect.get(settings, "hooks") : undefined;
  const groups: unknown =
    typeof hooks === "object" && hooks !== null ? Reflect.get(hooks, event) : undefined;
  if (!Array.isArray(groups)) throw new Error(`settings carry no ${event} groups`);
  return [...groups];
}

/** One `qfai init` run with its console output swallowed; returns what it wrote to stderr. */
async function initInto(root: string, force = false): Promise<string> {
  let stderr = "";
  await captureStdout(async () => {
    stderr = await captureStderr(async () => {
      await runInit({ dir: root, force, dryRun: false, yes: true });
    });
  });
  return stderr;
}

/** One `qfai init` run; returns what it wrote to stdout. */
async function initReporting(root: string, force = false): Promise<string> {
  return captureStdout(async () => {
    await captureStderr(async () => {
      await runInit({ dir: root, force, dryRun: false, yes: true });
    });
  });
}

/** Every hook entry of a parsed settings object, with the event it sits under. */
function entriesOf(settings: unknown): { event: string; entry: Record<string, unknown> }[] {
  const hooks: unknown =
    typeof settings === "object" && settings !== null ? Reflect.get(settings, "hooks") : undefined;
  if (typeof hooks !== "object" || hooks === null) throw new Error("settings carry no hooks");
  const found: { event: string; entry: Record<string, unknown> }[] = [];
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) throw new Error(`${event} is not an array`);
    for (const group of groups) {
      const entries: unknown = Reflect.get(group, "hooks");
      if (!Array.isArray(entries)) throw new Error(`a ${event} group has no entries`);
      for (const entry of entries) found.push({ event, entry: { ...entry } });
    }
  }
  return found;
}

/** The install check groups earlier templates held, exactly as they were written. */
async function earlierGroups(): Promise<unknown> {
  const fixture = path.join(
    assetsRoot,
    "..",
    "..",
    "tests",
    "fixtures",
    "claude-settings",
    "earlier-reminder-groups.json",
  );
  return JSON.parse(await readFile(fixture, "utf-8"));
}

async function seedSettings(
  root: string,
  settings: unknown,
  relativePath = SETTINGS,
): Promise<void> {
  await mkdir(path.dirname(path.join(root, relativePath)), { recursive: true });
  await writeFile(path.join(root, relativePath), `${JSON.stringify(settings, null, 2)}\n`, "utf-8");
}

/** The project's own permission entry is still first; init appends the shipped ones after it. */
function expectOwnPermissionFirst(settings: Record<string, unknown>): void {
  const permissions = settings.permissions;
  const allow: unknown =
    typeof permissions === "object" && permissions !== null
      ? Reflect.get(permissions, "allow")
      : undefined;
  expect(Array.isArray(allow) ? allow[0] : undefined).toBe("Bash(git status)");
}

async function readSettings(
  root: string,
  relativePath = SETTINGS,
): Promise<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(await readFile(path.join(root, relativePath), "utf-8"));
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("settings file is not a JSON object");
  }
  return { ...parsed };
}

async function withTempRoot(body: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(os.tmpdir(), "qfai-init-hooks-"));
  try {
    await body(root);
  } finally {
    await removeTempTree(root);
  }
}

// QFAI:EX-0001-0021-09
describe("qfai init and the reminder hooks", () => {
  it("seeds the whole settings file into a project that has none", async () => {
    await withTempRoot(async (root) => {
      await initInto(root);

      const text = await readFile(path.join(root, SETTINGS), "utf-8");
      expect(text).toContain(INSTALL_CHECK_HOOK_MARKER);
    });
  });

  it("writes no message text into the settings file, and the messages beside the rules", async () => {
    await withTempRoot(async (root) => {
      await initInto(root);

      const text = await readFile(path.join(root, SETTINGS), "utf-8");
      const messages: unknown = JSON.parse(
        await readFile(path.join(root, ".agents", "rules", "reminders.json"), "utf-8"),
      );
      if (typeof messages !== "object" || messages === null) throw new Error("no message table");
      expectNoEmbeddedReminderText(text, messages);
      const entries = entriesOf(JSON.parse(text));
      expect(entries.length).toBeGreaterThan(0);
      for (const { entry } of entries) {
        // The turn-end check runs the package's hook, not a reminder (`turnEndHook.test.ts`).
        if (entry.statusMessage === "QFAI turn-end check") continue;
        const args: unknown = entry.args;
        if (!Array.isArray(args)) throw new Error("entry has no args");
        expect(args[2]).toBe("${CLAUDE_PROJECT_DIR}/.agents/rules/reminders.json");
        expect(Object.keys(messages)).toContain(args[3]);
      }
    });
  });

  it("replaces every group an earlier release wrote with this release's", async () => {
    await withTempRoot(async (root) => {
      const earlier = await earlierGroups();
      if (typeof earlier !== "object" || earlier === null) throw new Error("fixture is empty");
      await seedSettings(root, { permissions: { allow: ["Bash(git status)"] }, ...earlier });

      const stdout = await initReporting(root);

      const settings = await readSettings(root);
      expectOwnPermissionFirst(settings);
      const messages: unknown = JSON.parse(
        await readFile(path.join(root, ".agents", "rules", "reminders.json"), "utf-8"),
      );
      expectNoEmbeddedReminderText(JSON.stringify(settings), messages);
      const shipped = entriesOf(
        JSON.parse(await readFile(path.join(assetsRoot, ".claude", "settings.json"), "utf-8")),
      ).map(({ event, entry }) => JSON.stringify({ event, entry }));
      for (const { event, entry } of entriesOf(settings)) {
        expect(shipped).toContain(JSON.stringify({ event, entry }));
      }
      expect(stdout).toContain("updated: .claude/settings.json");
      expect(stdout).not.toContain("(edited here)");
    });
  });

  it("keeps a group the project edited, and names it on every run", async () => {
    await withTempRoot(async (root) => {
      const edited = {
        matcher: "*",
        hooks: [
          {
            type: "command",
            statusMessage: INSTALL_CHECK_HOOK_MARKER,
            command: "node",
            args: ["-e", "console.log('our own reminder')"],
          },
        ],
      };
      await seedSettings(root, { hooks: { UserPromptSubmit: [edited] } });

      for (let run = 0; run < 2; run += 1) {
        const stdout = await initReporting(root);
        expect(readHookGroups(await readSettings(root))[0]).toEqual(edited);
        expect(stdout).toContain(
          `kept: .claude/settings.json hook group UserPromptSubmit "${INSTALL_CHECK_HOOK_MARKER}" (edited here)`,
        );
      }
    });
  });

  it("merges the entries into settings the project already had", async () => {
    await withTempRoot(async (root) => {
      const ownHook = { matcher: "Bash", hooks: [{ type: "command", command: "./own.sh" }] };
      await seedSettings(root, {
        permissions: { allow: ["Bash(git status)"] },
        hooks: { PreToolUse: [ownHook] },
      });

      await initInto(root);

      const settings = await readSettings(root);
      // Everything the project had is still there, and still first.
      expectOwnPermissionFirst(settings);
      const asText = JSON.stringify(settings);
      expect(asText).toContain("./own.sh");
      expect(asText).toContain(INSTALL_CHECK_HOOK_MARKER);
      expect(asText.indexOf("./own.sh")).toBeLessThan(asText.indexOf(INSTALL_CHECK_HOOK_MARKER));
    });
  });

  it("adds the groups a project lacks to one that carries only the install check", async () => {
    // The upgrade path, and the reason the merge decides per group. A project
    // that installed before a group existed carries a settings file the
    // create-only copy will not touch, so a rerun is the only way the group
    // reaches it.
    await withTempRoot(async (root) => {
      const shipped: unknown = JSON.parse(
        await readFile(path.join(assetsRoot, ".claude", "settings.json"), "utf-8"),
      );
      const prompt = readHookGroups(shipped);
      const earlier = prompt.filter((group) =>
        JSON.stringify(group).includes(INSTALL_CHECK_HOOK_MARKER),
      );
      expect(earlier.length).toBeGreaterThan(0);
      await seedSettings(root, { hooks: { UserPromptSubmit: earlier } });

      await initInto(root);

      const settings = await readSettings(root);
      for (const event of ["Stop", "SubagentStop"]) {
        expect(readHookGroups(settings, event), event).toEqual(readHookGroups(shipped, event));
      }
      // The group it already had is not duplicated by the ones it gained.
      expect(readHookGroups(settings)).toEqual(earlier);
    });
  });

  it("adds the entries exactly once across repeated runs", async () => {
    await withTempRoot(async (root) => {
      await seedSettings(root, { hooks: {} });

      await initInto(root);
      const afterFirst = await readFile(path.join(root, SETTINGS), "utf-8");
      await initInto(root);
      const afterSecond = await readFile(path.join(root, SETTINGS), "utf-8");

      expect(afterSecond).toBe(afterFirst);
      expect(afterSecond.split(INSTALL_CHECK_HOOK_MARKER)).toHaveLength(2);
    });
  });

  it("keeps an older same-marker group on normal and forced reinit", async () => {
    await withTempRoot(async (root) => {
      const own = { matcher: "Bash", hooks: [{ type: "command", command: "./own.sh" }] };
      const older = {
        matcher: "Ours",
        customSetting: "keep",
        hooks: [
          {
            type: "command",
            statusMessage: INSTALL_CHECK_HOOK_MARKER,
            command: "project-node",
            args: ["-e", "console.log('older install reminder')"],
          },
        ],
      };
      await seedSettings(root, {
        permissions: { allow: ["Bash(git status)"] },
        hooks: { UserPromptSubmit: [own, older] },
      });

      let previousText: string | undefined;
      for (const force of [false, true, false]) {
        await initInto(root, force);
        const settings = await readSettings(root);
        const hooks: unknown = settings.hooks;
        if (typeof hooks !== "object" || hooks === null) throw new Error("missing hooks");
        const groups: unknown = Reflect.get(hooks, "UserPromptSubmit");
        if (!Array.isArray(groups)) throw new Error("missing UserPromptSubmit groups");
        expect(groups).toEqual([own, older]);
        expect(JSON.stringify(groups).split(INSTALL_CHECK_HOOK_MARKER)).toHaveLength(2);
        expectOwnPermissionFirst(settings);
        const text = await readFile(path.join(root, SETTINGS), "utf-8");
        if (previousText !== undefined) expect(text).toBe(previousText);
        previousText = text;
      }
    });
  });

  it("leaves a settings file it cannot parse exactly as it found it, and says so", async () => {
    await withTempRoot(async (root) => {
      const damaged = '{ "hooks": "off",\n';
      await mkdir(path.join(root, ".claude"), { recursive: true });
      await writeFile(path.join(root, SETTINGS), damaged, "utf-8");

      const stderr = await initInto(root);

      expect(await readFile(path.join(root, SETTINGS), "utf-8")).toBe(damaged);
      expect(stderr).toContain("reminder hooks");
    });
  });

  // A directory at the settings path causes a read failure on every host.
  // Init reports it and still writes the other assets.
  it("reports a settings path it cannot read and still completes the run", async () => {
    await withTempRoot(async (root) => {
      await mkdir(path.join(root, SETTINGS), { recursive: true });

      const stderr = await initInto(root);

      expect(stderr).toContain("reminder hooks");
      expect(stderr).toContain(".claude/settings.json");
      // init got past it: the files it writes beside the hooks are all there.
      await expect(readFile(path.join(root, "AGENTS.md"), "utf-8")).resolves.toContain(
        "documentation-clarity.md",
      );
    });
  });
});

/** The install check group as a release wrote it before the program skipped automated prompts. */
async function groupBeforeNotificationFiltering(): Promise<Record<string, unknown>> {
  const group: unknown = readHookGroups(await earlierGroups())[1];
  if (typeof group !== "object" || group === null) throw new Error("fixture has no second group");
  return { ...group };
}

/** The groups among `groups` that carry the install check marker. */
function installCheckGroups(groups: readonly unknown[]): unknown[] {
  return groups.filter((candidate) =>
    JSON.stringify(candidate).includes(INSTALL_CHECK_HOOK_MARKER),
  );
}

describe("init upgrades the install check group from before notification filtering", () => {
  // QFAI:EX-0001-0021-09
  it.each([false, true])("replaces the group in place with force=%s", async (force) => {
    await withTempRoot(async (root) => {
      const own = [
        { matcher: "OwnBefore", hooks: [{ type: "command", command: "./before.sh" }] },
        { matcher: "OwnAfter", hooks: [{ type: "command", command: "./after.sh" }] },
      ];
      const custom = { model: "project-model", extra: { keep: true } };
      const earlier = await groupBeforeNotificationFiltering();
      const replacements = installCheckGroups(
        readHookGroups(await readSettings(assetsRoot), "UserPromptSubmit"),
      );
      expect(replacements).toHaveLength(1);
      await seedSettings(root, {
        ...custom,
        permissions: { allow: ["Bash(git status)"], deny: ["Bash(rm:*)"] },
        hooks: { UserPromptSubmit: [own[0], earlier, own[1]] },
      });
      const stdout = await initReporting(root, force);
      const settings = await readSettings(root);
      const groups = readHookGroups(settings, "UserPromptSubmit");
      expect(groups).toEqual([own[0], replacements[0], own[1]]);
      expect(groups[1]).not.toEqual(earlier);
      expect(settings).toMatchObject({ ...custom, permissions: { deny: ["Bash(rm:*)"] } });
      expectOwnPermissionFirst(settings);
      expect(stdout).toContain("updated: .claude/settings.json");
      expect(stdout).not.toContain("(edited here)");
      const messages: unknown = JSON.parse(
        await readFile(path.join(root, ".agents", "rules", "reminders.json"), "utf-8"),
      );
      expectNoEmbeddedReminderText(JSON.stringify(groups), messages);
      // A repeated run, forced or not, asks the same planner: it finds nothing to write.
      const updated = await readFile(path.join(root, SETTINGS), "utf-8");
      await expect(
        planReminderHooks(assetsRoot, root, CLAUDE_SETTINGS_RELATIVE_PATH),
      ).resolves.toEqual({ kind: "current", edited: [] });
      expect(await readFile(path.join(root, SETTINGS), "utf-8")).toBe(updated);
    });
  });

  // QFAI:EX-0001-0021-09
  it("retains an edited group even with force", async () => {
    await withTempRoot(async (root) => {
      const earlier = await groupBeforeNotificationFiltering();
      const entries = earlier.hooks;
      if (!Array.isArray(entries)) throw new Error("fixture group has no entries");
      const first: unknown = entries[0];
      if (typeof first !== "object" || first === null) throw new Error("fixture has no entry");
      const edited = { ...earlier, hooks: [{ ...first, command: "project-node" }] };
      await seedSettings(root, { hooks: { UserPromptSubmit: [edited] } });
      const kept = `kept: .claude/settings.json hook group UserPromptSubmit "${INSTALL_CHECK_HOOK_MARKER}" (edited here)`;
      const stdout = await initReporting(root, true);
      const groups = readHookGroups(await readSettings(root), "UserPromptSubmit");
      expect(groups[0]).toEqual(edited);
      expect(installCheckGroups(groups)).toEqual([edited]);
      expect(stdout).toContain(kept);
      // A repeated run, forced or not, asks the same planner: it writes nothing
      // and still names the edited group, which init prints on every run.
      const written = await readFile(path.join(root, SETTINGS), "utf-8");
      const plan = await planReminderHooks(assetsRoot, root, CLAUDE_SETTINGS_RELATIVE_PATH);
      expect(plan.kind).toBe("current");
      if (plan.kind !== "current") throw new Error(`expected a current plan, got ${plan.kind}`);
      expect(
        plan.edited.map((label) => keptHookGroupNote(CLAUDE_SETTINGS_RELATIVE_PATH, label)),
      ).toContain(kept);
      expect(await readFile(path.join(root, SETTINGS), "utf-8")).toBe(written);
    });
  });
});

// QFAI:EX-0001-0196-78
describe("writing planned reminder hooks after another writer touched the file", () => {
  const refusal =
    ".claude/settings.json was left unchanged: it changed after it was read, so the reminder hooks are not wired up. Run the command again to merge them into the new contents.";
  const otherWriter = `${JSON.stringify({ permissions: { deny: ["Bash(curl:*)"] } }, null, 2)}\n`;

  it("does not replace a settings file created after the plan found none", async () => {
    await withTempRoot(async (root) => {
      const plan = await planReminderHooks(assetsRoot, root, CLAUDE_SETTINGS_RELATIVE_PATH);
      if (plan.kind !== "create") throw new Error(`expected a create plan, got ${plan.kind}`);
      await mkdir(path.join(root, ".claude"), { recursive: true });
      await writeFile(path.join(root, SETTINGS), otherWriter, "utf-8");

      await expect(writeReminderHooks(plan)).resolves.toBe(refusal);
      expect(await readFile(path.join(root, SETTINGS), "utf-8")).toBe(otherWriter);
    });
  });

  it("does not replace a settings file edited between the read and the write", async () => {
    await withTempRoot(async (root) => {
      await seedSettings(root, { env: { OWN: "1" } });
      const plan = await planReminderHooks(assetsRoot, root, CLAUDE_SETTINGS_RELATIVE_PATH);
      if (plan.kind !== "update") throw new Error(`expected an update plan, got ${plan.kind}`);
      await writeFile(path.join(root, SETTINGS), otherWriter, "utf-8");

      await expect(writeReminderHooks(plan)).resolves.toBe(refusal);
      expect(await readFile(path.join(root, SETTINGS), "utf-8")).toBe(otherWriter);
    });
  });

  it("does not recreate a settings file removed between the read and the write", async () => {
    await withTempRoot(async (root) => {
      await seedSettings(root, { env: { OWN: "1" } });
      const plan = await planReminderHooks(assetsRoot, root, CLAUDE_SETTINGS_RELATIVE_PATH);
      if (plan.kind !== "update") throw new Error(`expected an update plan, got ${plan.kind}`);
      await rm(path.join(root, SETTINGS));

      await expect(writeReminderHooks(plan)).resolves.toBe(refusal);
      await expect(readFile(path.join(root, SETTINGS), "utf-8")).rejects.toThrow("ENOENT");
    });
  });

  it("writes the planned text when nothing touched the file", async () => {
    await withTempRoot(async (root) => {
      await seedSettings(root, { env: { OWN: "1" } });
      const plan = await planReminderHooks(assetsRoot, root, CLAUDE_SETTINGS_RELATIVE_PATH);
      if (plan.kind !== "update") throw new Error(`expected an update plan, got ${plan.kind}`);

      await expect(writeReminderHooks(plan)).resolves.toBeUndefined();
      expect(await readFile(path.join(root, SETTINGS), "utf-8")).toBe(plan.text);
      expect(await readSettings(root)).toMatchObject({ env: { OWN: "1" } });
    });
  });
});
