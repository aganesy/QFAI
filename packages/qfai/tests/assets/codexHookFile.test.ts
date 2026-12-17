/**
 * The Codex hook file `qfai init` writes, and the prompt-time reminder in it.
 *
 * Codex takes one command string rather than a program and its arguments, runs
 * it through whatever shell the session uses, and runs it from the session's
 * directory, which may be below the project root. So the entry's program finds
 * the message file itself, looking upward from where it runs, and is run here
 * through every shell this platform has from a subdirectory, from a project
 * below its git root, and from outside any repository.
 */

import { copyFile, mkdir, mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { INSTALL_CHECK_HOOK_MARKER } from "../../src/core/claudeCodeHooks.js";
import { reminderSettings } from "../helpers/reminderSettings.js";
import { CODEX_SHELL_TEST_TIMEOUT, runOnEveryShell } from "../helpers/codexHookShells.js";
import { EXIT_ZERO, spawnCaptured } from "../helpers/spawnCaptured.js";
import { removeTempTree } from "../helpers/tempTree.js";
import { expectNoEmbeddedReminderText } from "../helpers/reminderAssertions.js";

// tests/assets/<this file> -> tests -> packages/qfai -> packages -> repo root
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

const SHIPPED_MESSAGES = "packages/qfai/assets/init/root/.agents/rules/reminders.json";

/** What the install check message tells the agent to run. None of the projects below has a launcher, so the check prints. */
const REMEDY = "npm i -D qfai";

/** The Codex hook file `qfai init` writes, and this repository's own copy. */
const SHIPPED_CODEX = "packages/qfai/assets/init/.codex/hooks.json";
const OWN_CODEX = ".codex/hooks.json";

type Entry = Record<string, unknown>;
type Group = { readonly hooks: readonly Entry[] };

function asRecord(value: unknown, what: string): Entry {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return { ...value };
}

/** The groups under each event, rejecting a shape the tests below do not cover. */
async function readGroups(rel: string): Promise<Map<string, Group[]>> {
  const parsed: unknown = JSON.parse(await readFile(path.join(repoRoot, rel), "utf-8"));
  const hooks = asRecord(asRecord(parsed, rel).hooks, `${rel}: hooks`);
  const byEvent = new Map<string, Group[]>();
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) throw new Error(`${rel}: ${event} is not an array`);
    byEvent.set(
      event,
      groups.map((group: unknown) => {
        const entries = asRecord(group, `${rel}: a ${event} group`).hooks;
        if (!Array.isArray(entries)) throw new Error(`${rel}: a ${event} group has no entries`);
        return { hooks: entries.map((entry: unknown) => asRecord(entry, `${rel}: an entry`)) };
      }),
    );
  }
  return byEvent;
}

/** The one entry under `UserPromptSubmit` that carries `marker`. */
function promptEntry(groups: Map<string, Group[]>, marker: string): Entry {
  const entries = (groups.get("UserPromptSubmit") ?? [])
    .flatMap((group) => group.hooks)
    .filter((entry) => entry.statusMessage === marker);
  expect(entries, `no ${marker}`).toHaveLength(1);
  const entry = entries[0];
  if (entry === undefined) throw new Error(`no ${marker}`);
  return entry;
}

function commandOf(entry: Entry): string {
  const command = entry.command;
  if (typeof command !== "string") throw new Error("entry has no command string");
  return command;
}

/** The `additionalContext` of a printed envelope. */
function contextOf(stdout: string): string {
  const payload: unknown = JSON.parse(stdout);
  const output = asRecord(asRecord(payload, "the output").hookSpecificOutput, "hookSpecificOutput");
  expect(output.hookEventName).toBe("UserPromptSubmit");
  const context = output.additionalContext;
  if (typeof context !== "string") throw new Error("no additionalContext");
  return context;
}

/** What the entry's line prints when each shell runs it in `cwd`, which must exit 0. */
async function runThroughShell(entry: Entry, cwd: string): Promise<string> {
  const outputs: string[] = [];
  for (const { shell, result } of await runOnEveryShell(entry, cwd, "{}")) {
    expect(result.outcome, `${shell}: ${result.stderr}`).toBe(EXIT_ZERO);
    expect(result.stderr, shell).toBe("");
    outputs.push(result.stdout);
  }
  // Each shell's line prints the same thing, so one answer stands for all of them.
  expect(new Set(outputs).size).toBe(1);
  return outputs[0] ?? "";
}

// QFAI:EX-0001-0196-26
// QFAI:EX-0001-0196-27
// QFAI:EX-0001-0196-41
describe("the Codex hook file", { timeout: CODEX_SHELL_TEST_TIMEOUT }, () => {
  it("is the same in the shipped template and this repository", async () => {
    const [shipped, own] = await Promise.all(
      [SHIPPED_CODEX, OWN_CODEX].map((rel) => readFile(path.join(repoRoot, rel), "utf-8")),
    );
    expect(reminderSettings(own ?? "")).toBe(shipped);
  });

  it("carries the install check under the prompt event, and the turn-end check", async () => {
    const groups = await readGroups(SHIPPED_CODEX);
    expect([...groups.keys()]).toEqual(["UserPromptSubmit", "Stop", "SubagentStop"]);
    const markers = (groups.get("UserPromptSubmit") ?? []).map((group) =>
      group.hooks.map((entry) => entry.statusMessage),
    );
    expect(markers).toEqual([[INSTALL_CHECK_HOOK_MARKER]]);
  });

  it("runs one command string naming a message key, with a short timeout", async () => {
    const messages = asRecord(
      JSON.parse(await readFile(path.join(repoRoot, SHIPPED_MESSAGES), "utf-8")),
      "the message table",
    );
    const groups = await readGroups(SHIPPED_CODEX);
    for (const entry of (groups.get("UserPromptSubmit") ?? []).flatMap((group) => group.hooks)) {
      expect(entry.type).toBe("command");
      expect(entry.args).toBeUndefined();
      expect(entry.commandWindows).toBeUndefined();
      const command = commandOf(entry);
      const match = /^node -e "[^"]*" ([a-z-]+)$/.exec(command);
      expect(match, command).not.toBeNull();
      expect(Object.keys(messages)).toContain(match?.[1]);
      expectNoEmbeddedReminderText(command, messages);
      expect(entry.timeout).toBeGreaterThan(0);
      expect(entry.timeout).toBeLessThanOrEqual(30);
    }
  });

  it("finds the message from a subdirectory, and prints nothing outside a repository", async () => {
    const project = await mkdtemp(path.join(os.tmpdir(), "qfai-codex-hooks-"));
    const outside = await mkdtemp(path.join(os.tmpdir(), "qfai-codex-outside-"));
    try {
      const init = await spawnCaptured("git", ["init", "-q"], { cwd: project });
      expect(init.outcome, init.stderr).toBe(EXIT_ZERO);
      await mkdir(path.join(project, ".agents", "rules"), { recursive: true });
      await copyFile(
        path.join(repoRoot, SHIPPED_MESSAGES),
        path.join(project, ".agents", "rules", "reminders.json"),
      );
      const subdirectory = path.join(project, "src", "deep");
      await mkdir(subdirectory, { recursive: true });

      const groups = await readGroups(SHIPPED_CODEX);
      const check = promptEntry(groups, INSTALL_CHECK_HOOK_MARKER);
      expect(contextOf(await runThroughShell(check, subdirectory))).toContain(REMEDY);
      expect(await runThroughShell(check, outside)).toBe("");
    } finally {
      await removeTempTree(project);
      await removeTempTree(outside);
    }
  });

  it("finds a project's own message below its git root, and none above that root", async () => {
    // A name with a space, `&` and parentheses, which each shell would split or run unquoted.
    const base = await mkdtemp(path.join(os.tmpdir(), "qfai codex & (x) "));
    try {
      const seedMessages = async (dir: string): Promise<void> => {
        await mkdir(path.join(dir, ".agents", "rules"), { recursive: true });
        await copyFile(
          path.join(repoRoot, SHIPPED_MESSAGES),
          path.join(dir, ".agents", "rules", "reminders.json"),
        );
      };
      const gitInit = async (dir: string): Promise<void> => {
        await mkdir(dir, { recursive: true });
        const init = await spawnCaptured("git", ["init", "-q"], { cwd: dir });
        expect(init.outcome, init.stderr).toBe(EXIT_ZERO);
      };
      // The project, and the message file init wrote into it, sit below the git root.
      const monorepo = path.join(base, "monorepo");
      await gitInit(monorepo);
      const project = path.join(monorepo, "packages", "app");
      await seedMessages(project);
      const inside = path.join(project, "src");
      await mkdir(inside, { recursive: true });
      const sibling = path.join(monorepo, "packages", "other");
      await mkdir(sibling, { recursive: true });
      // A repository whose parent directory holds a message file it does not own.
      await seedMessages(base);
      const nested = path.join(base, "nested");
      await gitInit(nested);

      const groups = await readGroups(SHIPPED_CODEX);
      const check = promptEntry(groups, INSTALL_CHECK_HOOK_MARKER);
      for (const cwd of [project, inside]) {
        expect(contextOf(await runThroughShell(check, cwd))).toContain(REMEDY);
      }
      expect(await runThroughShell(check, sibling)).toBe("");
      expect(await runThroughShell(check, nested)).toBe("");
    } finally {
      await removeTempTree(base);
    }
  });
});
