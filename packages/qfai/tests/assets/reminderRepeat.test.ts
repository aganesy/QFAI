import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import { projectDirOf, runReminderHook } from "../helpers/reminderHooks.js";
import { expectPointer } from "../helpers/reminderAssertions.js";

// tests/assets/<this file> -> tests -> packages/qfai -> packages -> repo root
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

/** This repository's own hooks, and the copy `qfai init` writes. */
const SETTINGS = [".claude/settings.json", "packages/qfai/assets/init/.claude/settings.json"];

type Entry = { readonly command?: string; readonly args?: readonly string[] };
type Group = { readonly hooks: readonly Entry[] };

/**
 * The free-text entry reminder, the one place the routing rule is stated, follows its full form with
 * a one-line pointer on every later prompt.
 */
const KEY = "free-text-entry";
const REFERENCE = "qfai-run";

/** Repeated delivery is checked through invocation twenty-one. */
const PERIOD = 20;

/** Session ids this file made, so the counters they left in the temp directory can go. */
const sessions: string[] = [];

function newSession(): string {
  const id = `repeat-${randomUUID()}`;
  sessions.push(id);
  return id;
}

afterAll(async () => {
  const names = await readdir(os.tmpdir());
  await Promise.all(
    names
      .filter((name) => sessions.some((id) => name.startsWith(`qfai-reminder-${id}-`)))
      .map((name) => rm(path.join(os.tmpdir(), name), { force: true })),
  );
});

async function entries(rel: string): Promise<ReadonlyMap<string, Entry>> {
  const parsed: { hooks: Record<string, readonly Group[]> } = JSON.parse(
    await readFile(path.join(repoRoot, rel), "utf-8"),
  );
  const byKey = new Map<string, Entry>();
  for (const groups of Object.values(parsed.hooks)) {
    for (const group of groups) {
      for (const entry of group.hooks) byKey.set(entry.args?.[3] ?? "", entry);
    }
  }
  return byKey;
}

/** The entry carrying the free-text entry reminder. */
async function entryOf(rel: string): Promise<Entry> {
  const entry = (await entries(rel)).get(KEY);
  if (entry === undefined) throw new Error(`no entry carries ${KEY}`);
  return entry;
}

/** What one call prints. */
function call(rel: string, entry: Entry, input: Record<string, unknown>): Promise<string> {
  return runReminderHook(entry, projectDirOf(repoRoot, rel), JSON.stringify(input));
}

function contextOf(stdout: string): string {
  expect(stdout.trim(), "a relevant reminder must emit a JSON envelope").not.toBe("");
  const parsed: unknown = JSON.parse(stdout);
  if (typeof parsed !== "object" || parsed === null) throw new Error("no hook envelope");
  expect(parsed).not.toHaveProperty("briefContext");
  const output: unknown = Reflect.get(parsed, "hookSpecificOutput");
  if (typeof output !== "object" || output === null) throw new Error("no hookSpecificOutput");
  const context: unknown = Reflect.get(output, "additionalContext");
  if (typeof context !== "string") throw new Error("no additionalContext");
  return context;
}

async function fullContext(): Promise<string> {
  const messages: Record<string, unknown> = JSON.parse(
    await readFile(
      path.join(repoRoot, "packages/qfai/assets/init/root/.agents/rules/reminders.json"),
      "utf-8",
    ),
  );
  const message = messages[KEY];
  if (typeof message !== "object" || message === null) throw new Error("no message");
  return contextOf(
    JSON.stringify({ hookSpecificOutput: Reflect.get(message, "hookSpecificOutput") }),
  );
}

describe.each(SETTINGS)("%s sends the entry reminder in full first and in brief later", (rel) => {
  // QFAI:EX-0001-0196-55
  it("prints it in full once, then a one-line pointer on every relevant trigger", async () => {
    const entry = await entryOf(rel);
    const full = await fullContext();
    const input = { session_id: newSession(), prompt: "Fix the failing test" };
    expect(contextOf(await call(rel, entry, input))).toBe(full);
    for (let count = 2; count <= PERIOD + 1; count += 1) {
      expectPointer(contextOf(await call(rel, entry, input)), full, REFERENCE);
    }
  });

  // QFAI:EX-0001-0196-55
  it("keeps counters separate by session and optional agent", async () => {
    const entry = await entryOf(rel);
    const session_id = newSession();
    const full = await fullContext();
    for (const input of [
      { session_id },
      { session_id, agent_id: "helper" },
      { session_id: newSession() },
    ]) {
      expect(contextOf(await call(rel, entry, input))).toBe(full);
      expectPointer(contextOf(await call(rel, entry, input)), full, REFERENCE);
    }
  });

  // QFAI:EX-0001-0196-55
  it("falls back to full context on every trigger without a usable identity", async () => {
    const entry = await entryOf(rel);
    const full = await fullContext();
    for (const input of [{}, { session_id: 7 }]) {
      expect(contextOf(await call(rel, entry, input))).toBe(full);
      expect(contextOf(await call(rel, entry, input))).toBe(full);
    }
  });

  // QFAI:EX-0001-0196-55
  it("falls back to full context and exit zero when the counter cannot be stored", async () => {
    const entry = await entryOf(rel);
    const session_id = newSession();
    const counter = path.join(os.tmpdir(), `qfai-reminder-${session_id}-main-${KEY}`);
    await mkdir(counter);
    try {
      const full = await fullContext();
      expect(contextOf(await call(rel, entry, { session_id }))).toBe(full);
      expect(contextOf(await call(rel, entry, { session_id }))).toBe(full);
    } finally {
      await rm(counter, { recursive: true, force: true });
    }
  });

  const promptCall = (entry: Entry, input: Record<string, unknown>): Promise<string> =>
    call(rel, entry, { hook_event_name: "UserPromptSubmit", ...input });

  // QFAI:EX-0001-0196-26
  // QFAI:EX-0001-0196-55
  it("filters CI-monitor prompt lines before each session and agent counter", async () => {
    const entry = await entryOf(rel);
    const session_id = newSession();
    const full = await fullContext();
    for (const identity of [{ session_id }, { session_id, agent_id: "helper" }]) {
      for (const prompt of [
        "<ci-monitor-event>CI finished</ci-monitor-event>",
        ' \t<ci-monitor-event status="completed">CI finished</ci-monitor-event>',
        'Host notification\n\t<ci-monitor-event\nstatus="completed">CI finished</ci-monitor-event>',
      ]) {
        expect(await promptCall(entry, { ...identity, prompt }), prompt).toBe("");
      }
      const first = await promptCall(entry, { ...identity, prompt: "Fix the failing test" });
      expect(contextOf(first)).toBe(full);
      expect(JSON.parse(first)).toMatchObject({
        hookSpecificOutput: { hookEventName: "UserPromptSubmit" },
      });
      const second = await promptCall(entry, { ...identity, prompt: "Continue the same fix" });
      expectPointer(contextOf(second), full, REFERENCE);
      expect(JSON.parse(second)).toMatchObject({
        hookSpecificOutput: { hookEventName: "UserPromptSubmit" },
      });
    }
  });

  // QFAI:EX-0001-0196-26
  it("keeps ordinary CI-marker mentions and other tag names eligible", async () => {
    const entry = await entryOf(rel);
    const full = await fullContext();
    for (const prompt of [
      "Explain <ci-monitor-event> for this watcher",
      "<ci-monitor-eventual>Fix the failing test</ci-monitor-eventual>",
      "<ci-monitor-event/> Fix the failing test",
    ]) {
      expect(contextOf(await promptCall(entry, { session_id: newSession(), prompt })), prompt).toBe(
        full,
      );
    }
  });

  // QFAI:EX-0001-0196-55
  it("filters known Claude notification prompts before counting", async () => {
    const entry = await entryOf(rel);
    const full = await fullContext();
    const session_id = newSession();
    for (const prompt of [
      "<task-notification>Done</task-notification>",
      '<wake reason="external-event">CI finished</wake>',
      "[SYSTEM NOTIFICATION - NOT USER INPUT]\nCI finished",
      "<ci-monitor-event>\nbuild passed</ci-monitor-event>",
      // A marker on a later line of a CRLF-separated prompt is still a line-opening marker.
      "Status follows.\r\n<ci-monitor-event>\r\nbuild passed",
    ]) {
      expect(await call(rel, entry, { session_id, prompt })).toBe("");
    }
    // The markers are case-sensitive: a differently cased wrapper is an ordinary prompt.
    const cased = await call(rel, entry, {
      session_id: newSession(),
      prompt: "<CI-Monitor-Event>\nbuild",
    });
    expect(contextOf(cased)).toBe(full);
    expect(contextOf(await call(rel, entry, { session_id, prompt: "Fix the failing test" }))).toBe(
      full,
    );
  });
});
