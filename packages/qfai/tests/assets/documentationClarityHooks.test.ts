/**
 * The Claude Code hooks `qfai init` seeds, checked as configuration and as
 * something that runs.
 *
 * A hook that parses but prints nothing Claude Code can read is silently dead,
 * so the only evidence the reminder arrives is a run whose stdout parses as the
 * documented JSON envelope. Every shipped entry is executed here for exactly
 * that reason.
 *
 * The entries carry no message. Each runs one fixed reader over
 * `.agents/rules/reminders.json`, which `qfai init` refreshes where the project
 * has not edited it, so a changed message reaches a project that installed an
 * earlier release. The settings file does not change with the message.
 */

import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import {
  FREE_TEXT_ENTRY_HOOK_MARKER,
  INSTALL_CHECK_HOOK_MARKER,
} from "../../src/core/claudeCodeHooks.js";
import {
  PROJECT_DIR_PLACEHOLDER,
  projectDirOf,
  runReminderHook,
} from "../helpers/reminderHooks.js";
import { flat, sectionOf } from "../helpers/shippedAssistant.js";
import { reminderSettings } from "../helpers/reminderSettings.js";
import { removeTempTree } from "../helpers/tempTree.js";
import { expectNoEmbeddedReminderText } from "../helpers/reminderAssertions.js";

/** Where every entry reads its message, as the settings file names it. */
const MESSAGES_ARG = `${PROJECT_DIR_PLACEHOLDER}/.agents/rules/reminders.json`;

/** The shipped message file. */
const SHIPPED_MESSAGES = "packages/qfai/assets/init/root/.agents/rules/reminders.json";

/**
 * What each reminder names, by the marker its entries carry.
 *
 * The last two cases below hold a property of every entry in the file rather
 * than of a named one, so a reminder added later is covered without touching
 * them. What it costs is a row here, and a marker absent from this table is
 * itself the failure those cases report.
 */
const RESTATES: ReadonlyMap<string, string> = new Map([
  // The skill the request is sent to.
  [FREE_TEXT_ENTRY_HOOK_MARKER, "qfai-run"],
  [INSTALL_CHECK_HOOK_MARKER, "npm i -D qfai"],
]);

// tests/assets/<this file> -> tests -> packages/qfai -> packages -> repo root
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

/** The shipped template, and this repository's own copy of it. */
const SETTINGS_PATHS = ["packages/qfai/assets/init/.claude/settings.json", ".claude/settings.json"];

interface HookEntry {
  readonly type: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly statusMessage: string;
  readonly if?: string;
}

interface HookGroup {
  readonly matcher: string;
  readonly hooks: readonly HookEntry[];
}

/** The parsed `hooks` table, rejecting anything the shape below does not cover. */
function readHooks(text: string): ReadonlyMap<string, readonly HookGroup[]> {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null || !("hooks" in parsed)) {
    throw new Error("settings file carries no hooks table");
  }
  const hooks: unknown = parsed.hooks;
  if (typeof hooks !== "object" || hooks === null) {
    throw new Error("hooks is not an object");
  }
  const byEvent = new Map<string, readonly HookGroup[]>();
  for (const [event, groups] of Object.entries(hooks)) {
    // The turn-end check events take no matcher and carry no reminder; their own test reads them.
    if (event === "Stop" || event === "SubagentStop") continue;
    if (!Array.isArray(groups)) throw new Error(`${event} is not an array`);
    byEvent.set(event, groups.map(toGroup));
  }
  return byEvent;
}

function toGroup(value: unknown): HookGroup {
  if (typeof value !== "object" || value === null) throw new Error("hook group is not an object");
  const matcher: unknown = Reflect.get(value, "matcher");
  const entries: unknown = Reflect.get(value, "hooks");
  if (typeof matcher !== "string") throw new Error("hook group has no matcher");
  if (!Array.isArray(entries)) throw new Error("hook group has no entries");
  return { matcher, hooks: entries.map(toEntry) };
}

function toEntry(value: unknown): HookEntry {
  if (typeof value !== "object" || value === null) throw new Error("hook entry is not an object");
  const type: unknown = Reflect.get(value, "type");
  const command: unknown = Reflect.get(value, "command");
  const args: unknown = Reflect.get(value, "args");
  const statusMessage: unknown = Reflect.get(value, "statusMessage");
  const condition: unknown = Reflect.get(value, "if");
  if (typeof type !== "string" || typeof command !== "string") {
    throw new Error("hook entry has no type or command");
  }
  if (!Array.isArray(args) || !args.every((arg): arg is string => typeof arg === "string")) {
    throw new Error("hook entry args are not strings");
  }
  if (typeof statusMessage !== "string") throw new Error("hook entry has no statusMessage");
  return {
    type,
    command,
    args,
    statusMessage,
    ...(typeof condition === "string" ? { if: condition } : {}),
  };
}

describe.each(SETTINGS_PATHS)("%s", (rel) => {
  let hooks: ReadonlyMap<string, readonly HookGroup[]>;
  let catalog: unknown;

  beforeAll(async () => {
    const text = await readFile(path.join(repoRoot, rel), "utf-8");
    hooks = readHooks(rel === ".claude/settings.json" ? reminderSettings(text) : text);
    catalog = JSON.parse(await readFile(path.join(repoRoot, SHIPPED_MESSAGES), "utf-8"));
  });

  it("runs a program directly, with no shell and no message of its own", () => {
    const readers = new Set<string>();
    for (const [, groups] of hooks) {
      for (const group of groups) {
        for (const entry of group.hooks) {
          expect(entry.type).toBe("command");
          // `args` present means exec form: the payload never reaches a shell,
          // so quoting cannot differ between platforms.
          expect(entry.command).toBe("node");
          expect(entry.args[0]).toBe("-e");
          expect([...RESTATES.keys()]).toContain(entry.statusMessage);
          // The reader, the file it reads and the key of one message. The text
          // lives in the file, so a release that changes it leaves this alone.
          expect(entry.args).toHaveLength(4);
          expect(entry.args[2]).toBe(MESSAGES_ARG);
          expectNoEmbeddedReminderText(entry.args.join(" "), catalog);
          readers.add(entry.args[1] ?? "");
        }
      }
    }
    // One reader for the free-text entry schedule and one for the install check.
    expect(readers.size, "each entry uses one of the two readers").toBe(2);
    for (const reader of readers) {
      expect(reader).toContain("process.argv[1]");
      expect(reader).toContain("process.argv[2]");
    }
  });

  it("names only messages the shipped file carries, and every one of them", async () => {
    const messages: unknown = JSON.parse(
      await readFile(path.join(repoRoot, SHIPPED_MESSAGES), "utf-8"),
    );
    if (typeof messages !== "object" || messages === null) throw new Error("no message table");
    const named = new Set<string>();
    for (const [, groups] of hooks) {
      for (const group of groups) {
        for (const entry of group.hooks) named.add(entry.args[3] ?? "");
      }
    }
    expect([...named].sort()).toEqual(Object.keys(messages).sort());
  });

  it("prints nothing and exits 0 when the message file is missing or unreadable", async () => {
    // A reminder is worth less than the session it runs in. `runReminderHook`
    // rejects on a non-zero exit, so a resolved empty string is both halves.
    const project = await mkdtemp(path.join(os.tmpdir(), "qfai-reminder-hook-"));
    try {
      const entries = [...hooks.values()].flatMap((groups) => groups.flatMap((g) => g.hooks));
      for (const entry of entries) {
        await expect(runReminderHook(entry, project)).resolves.toBe("");
      }
      await mkdir(path.join(project, ".agents", "rules"), { recursive: true });
      await writeFile(
        path.join(project, ".agents", "rules", "reminders.json"),
        "{ not json",
        "utf-8",
      );
      for (const entry of entries) {
        await expect(runReminderHook(entry, project)).resolves.toBe("");
      }
      await writeFile(path.join(project, ".agents", "rules", "reminders.json"), "{}\n", "utf-8");
      for (const entry of entries) {
        await expect(runReminderHook(entry, project)).resolves.toBe("");
      }
    } finally {
      await removeTempTree(project);
    }
  });

  it("gives every group under one event its own set of markers", () => {
    // How the upgrade merge tells one group from another. Two groups under the
    // same event with the same markers are one group to it, so a project
    // holding either is credited with both and never receives the other.
    for (const [event, groups] of hooks) {
      const identities = groups.map((group) =>
        JSON.stringify([...group.hooks.map((entry) => entry.statusMessage)].sort()),
      );
      expect(new Set(identities).size, `two ${event} groups share a marker set`).toBe(
        identities.length,
      );
    }
  });

  it("prints the documented envelope for its own event", async () => {
    for (const [event, groups] of hooks) {
      for (const group of groups) {
        for (const entry of group.hooks) {
          // Prints only where this checkout has no launcher, which the checkout
          // running the suite usually has; its own test builds a project with none.
          if (entry.statusMessage === INSTALL_CHECK_HOOK_MARKER) continue;
          const stdout = await runReminderHook(entry, projectDirOf(repoRoot, rel));
          const payload: unknown = JSON.parse(stdout);
          if (typeof payload !== "object" || payload === null) {
            throw new Error("hook printed something other than an object");
          }
          const output: unknown = Reflect.get(payload, "hookSpecificOutput");
          if (typeof output !== "object" || output === null) {
            throw new Error("hook printed no hookSpecificOutput");
          }
          expect(Reflect.get(output, "hookEventName")).toBe(event);
          const context: unknown = Reflect.get(output, "additionalContext");
          expect(typeof context).toBe("string");
          if (typeof context !== "string") return;
          // The reminder names what it points at, and stays short enough to
          // sit in front of the model on every fire.
          const master = RESTATES.get(entry.statusMessage);
          expect(master, `no name recorded for ${entry.statusMessage}`).toBeDefined();
          expect(context).toContain(master);
          expect(context.length).toBeLessThan(1000);
        }
      }
    }
  });
});

// The shipped catalog is one file, whichever settings file wires it.
describe("the shipped reminder catalog", () => {
  let catalog: unknown;

  beforeAll(async () => {
    catalog = JSON.parse(await readFile(path.join(repoRoot, SHIPPED_MESSAGES), "utf-8"));
  });

  // QFAI:EX-0001-0196-70
  it("keeps a brief form for the free-text entry alone, and every full form short", () => {
    if (typeof catalog !== "object" || catalog === null) throw new Error("no reminder catalog");
    for (const [key, message] of Object.entries(catalog)) {
      if (typeof message !== "object" || message === null) continue;
      if (key !== "free-text-entry") {
        expect(message, `${key} keeps a brief form`).not.toHaveProperty("briefContext");
      }
      const brief: unknown = Reflect.get(message, "briefContext");
      if (typeof brief === "string") {
        expect(brief, `${key} brief sends the agent back to the file`).not.toMatch(/\bread\b/i);
        expect(brief, `${key} brief names no skill`).toContain("qfai-run");
      }
      const output: unknown = Reflect.get(message, "hookSpecificOutput");
      const full: unknown =
        typeof output === "object" && output !== null
          ? Reflect.get(output, "additionalContext")
          : undefined;
      if (typeof full === "string") {
        // One or two sentences. The split is a rough guard; the 500-character cap below is the
        // real bound on what a reminder may carry.
        const sentences = full.split(/[.?!](?:\s|$)/).filter((part) => part.trim() !== "");
        expect(sentences.length, `${key} is longer than two sentences`).toBeLessThanOrEqual(2);
        expect(full.length, `${key} is longer than two lines`).toBeLessThan(500);
      }
    }
  });
});

// These guards cover the rule's own text, not an agent's judgment.
describe("documentation clarity rule scope", () => {
  let master: string;

  beforeAll(async () => {
    master = await readFile(
      path.join(repoRoot, "packages/qfai/assets/init/root/.agents/rules/documentation-clarity.md"),
      "utf-8",
    );
  });

  function clauses(text: string): string[] {
    return flat(text).split(/[.;!?]\s+/);
  }

  function expectRequestedRecordScope(text: string): void {
    const condition =
      clauses(text).find(
        (clause) =>
          /\buser\b/i.test(clause) &&
          /\brequest\w*\b/i.test(clause) &&
          /\b(?:incident|event|work)\b/i.test(clause) &&
          /\b(?:record|report|account)\w*\b/i.test(clause),
      ) ?? "";
    expect(condition, "the record exception needs an explicit user request").toMatch(
      /\b(?:explicit\w*|express\w*|specifically)\b/i,
    );
    expect(condition, "the exception must be conditional").toMatch(
      /\b(?:only|if|when|exception)\b/i,
    );
    expect(text).toMatch(/\b(?:necessary|needed|required)\b/i);
    expect(
      clauses(text).some(
        (clause) =>
          /\b(?:observed|factual)\b/i.test(clause) && /\b(?:events?|facts?)\b/i.test(clause),
      ),
      "the record names observed events",
    ).toBe(true);
    expect(text).toMatch(/\bevidence\b/i);
    expect(text).toMatch(/\b(?:uncertainty|unverified|unknowns?)\b/i);
    expect(text).toMatch(/\bcurrent\b[^.;]*\bimpact\b/i);
    expect(text).toMatch(/\bnext\b[^.;]*\b(?:actions?|steps?)\b/i);
  }

  function expectOrdinaryHistoryExcluded(text: string): void {
    expect(text).toMatch(/\b(?:specifications?|specs?)\b/i);
    expect(text).toMatch(/\bchange\b/i);
    const prohibition =
      clauses(text).find(
        (clause) =>
          /\b(?:no|not|never|omit|exclude)\b/i.test(clause) &&
          ((/\b(?:design|implementation)\b/i.test(clause) && /\bhistory\b/i.test(clause)) ||
            /how (?:the )?work went/i.test(clause)),
      ) ?? "";
    expect(prohibition, "ordinary specifications and change descriptions exclude history").not.toBe(
      "",
    );
  }

  it("keeps source and ordinary Markdown identifier restrictions and existing exceptions", () => {
    const identifiers = flat(sectionOf(master, "## 1."));
    expect(identifiers).toMatch(/Never write[^.]*source code or Markdown files/i);
    expect(identifiers).toMatch(/Pull request and issue bodies[^.]*outside this clause/i);
    expect(identifiers).toMatch(/Numbers and links belong[^.]*commit messages and the changelog/i);
    expect(identifiers).toContain("Spec-tree IDs");
    expect(identifiers).toContain("Names the reader sees");
  });

  it("gives clause two the same narrow record exception without weakening ordinary writing", () => {
    const history = flat(sectionOf(master, "## 2."));
    expectRequestedRecordScope(history);
    expectOrdinaryHistoryExcluded(history);
  });

  it("makes the re-read check distinguish requested records from excluded design history", () => {
    const reread = flat(sectionOf(master, "## 9."));
    const historyCheck =
      reread.split("|").find((cell) => /(?:how the work went|\bhistory\b)/i.test(cell)) ?? "";
    expect(historyCheck).toMatch(/\b(?:request\w*|exception|clause 2)\b|§\s*2/i);
    expect(reread).toMatch(/\b(?:explicit\w*|express\w*|specifically)\b/i);
    expect(reread).toMatch(/\b(?:incident|event|work)\b[^.;]*\b(?:record|report|account)\w*\b/i);
  });
});

describe("shipped template and this repository agree", () => {
  it("carries the same hooks in both copies", async () => {
    const [shipped, own] = await Promise.all(
      SETTINGS_PATHS.map((rel) => readFile(path.join(repoRoot, rel), "utf-8")),
    );

    // The hooks and the allow list are shared. `permissions.ask` is this
    // repository's own: it stops the commands that tag and publish
    // (`releaseCommandStop.test.ts`). So are the session tools in
    // REPO_ONLY_ALLOW: unattended sessions here schedule check-ins and report
    // back, and an adopter's host may have no such tools.
    const REPO_ONLY_ALLOW: ReadonlySet<string> = new Set([
      "mcp__claude-code-remote__send_later",
      "mcp__claude-code-remote__send_message",
    ]);
    const shared = (text: string): unknown => {
      const settings: Record<string, unknown> = JSON.parse(text);
      const permissions = settings.permissions;
      const allow: unknown =
        typeof permissions === "object" && permissions !== null
          ? Reflect.get(permissions, "allow")
          : undefined;
      return {
        hooks: settings.hooks,
        allow: Array.isArray(allow)
          ? allow.filter(
              (entry: unknown) => typeof entry !== "string" || !REPO_ONLY_ALLOW.has(entry),
            )
          : allow,
      };
    };

    expect(shared(reminderSettings(own ?? ""))).toEqual(shared(shipped ?? ""));
  });
});
