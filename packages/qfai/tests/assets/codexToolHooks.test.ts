/**
 * The reminder entries in the Codex hook file, as command lines.
 *
 * Codex takes one command string and runs it through whatever shell the session
 * uses. These tests run each entry with the input Codex sends, through every
 * shell this platform has: `sh`, and on Windows also `cmd.exe /C` and
 * PowerShell.
 */

import { randomUUID } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import {
  CODEX_SHELL_TEST_TIMEOUT,
  CODEX_SHELLS,
  type CodexShell,
  runCodexLine,
} from "../helpers/codexHookShells.js";
import { EXIT_ZERO, type Spawned, spawnCaptured } from "../helpers/spawnCaptured.js";
import { removeTempTree } from "../helpers/tempTree.js";
import { expectNoEmbeddedReminderText, expectPointer } from "../helpers/reminderAssertions.js";

// tests/assets/<this file> -> tests -> packages/qfai -> packages -> repo root
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

const SHIPPED_MESSAGES = "packages/qfai/assets/init/root/.agents/rules/reminders.json";
const SHIPPED_CODEX = "packages/qfai/assets/init/.codex/hooks.json";
/** The event every reminder entry sits under, and the entry these tests run. */
const EVENT = "UserPromptSubmit";
const KEY = "free-text-entry";
const REFERENCE = "qfai-run";
/** An entry's one line: `node -e`, its program in double quotes, and one message key. */
const LINE = /^node -e "([^"]*)" ([a-z-]+)$/;

type Entry = Record<string, unknown>;
type Group = { readonly hooks: readonly Entry[] };

function asRecord(value: unknown, what: string): Entry {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return { ...value };
}

async function readGroups(rel: string): Promise<Group[]> {
  const parsed: unknown = JSON.parse(await readFile(path.join(repoRoot, rel), "utf-8"));
  const groups = asRecord(asRecord(parsed, rel).hooks, `${rel}: hooks`)[EVENT];
  if (!Array.isArray(groups)) throw new Error(`${rel}: ${EVENT} is not an array`);
  return groups.map((group: unknown) => {
    const record = asRecord(group, `${rel}: a ${EVENT} group`);
    if (!Array.isArray(record.hooks)) throw new Error(`${rel}: a ${EVENT} group has no entries`);
    return { hooks: record.hooks.map((entry: unknown) => asRecord(entry, `${rel}: an entry`)) };
  });
}

function commandOf(entry: Entry): string {
  const command = entry.command;
  if (typeof command !== "string") throw new Error("entry has no command string");
  return command;
}

/** The program and the message key of an entry's line. */
function partsOf(entry: Entry): { readonly program: string; readonly key: string } {
  const match = LINE.exec(commandOf(entry));
  if (match === null) throw new Error(`not a one-line reader: ${commandOf(entry)}`);
  return { program: match[1] ?? "", key: match[2] ?? "" };
}

/** Every reminder entry of the shipped Codex hook file. */
async function codexEntries(): Promise<Entry[]> {
  return (await readGroups(SHIPPED_CODEX)).flatMap((group) => group.hooks);
}

/** The one Codex entry that runs the free-text entry reminder. */
async function codexEntry(): Promise<Entry> {
  const entries = (await codexEntries()).filter((entry) => partsOf(entry).key === KEY);
  expect(entries, `no entry for ${KEY}`).toHaveLength(1);
  const entry = entries[0];
  if (entry === undefined) throw new Error(`no entry for ${KEY}`);
  return entry;
}

/** The hook input Codex writes to stdin for one prompt. */
function codexInput(prompt: string): string {
  return JSON.stringify({
    session_id: "s",
    turn_id: "t",
    transcript_path: null,
    cwd: "/project",
    hook_event_name: EVENT,
    model: "m",
    permission_mode: "default",
    prompt,
  });
}

/** A prompt holding what each shell would expand, redirect or split were it to reach one. */
const SHELL_ACTIVE_PROMPT = "gh api repos/o/r | jq .x > out & echo ^(y) <in %PATH% $env:X";

/** A git repository holding the shipped message table, and a subdirectory of it to run from. */
async function withProject(run: (cwd: string) => Promise<void>): Promise<void> {
  const project = await mkdtemp(path.join(os.tmpdir(), "qfai-codex-tool-hooks-"));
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
    await run(subdirectory);
  } finally {
    await removeTempTree(project);
  }
}

/** Session ids this file made, so the counters they left in the temp directory can go. */
const sessions: string[] = [];

function newSession(): string {
  const id = `codex-${randomUUID()}`;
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

/** The input with `session_id` set to `session`, or removed when `session` is `null`. */
function inSession(input: string, session: string | null): string {
  const record = asRecord(JSON.parse(input), "the input");
  delete record.session_id;
  if (session !== null) record.session_id = session;
  return JSON.stringify(record);
}

/** The event named in what one shell's run printed, or `null` when it printed nothing. */
function eventOf(shell: string, result: Spawned): string | null {
  expect(result.outcome, `${shell}: ${result.stderr}`).toBe(EXIT_ZERO);
  expect(result.stderr, shell).toBe("");
  if (result.stdout.trim() === "") return null;
  const payload = asRecord(JSON.parse(result.stdout), "the output");
  const output = asRecord(payload.hookSpecificOutput, "hookSpecificOutput");
  expect(typeof output.additionalContext).toBe("string");
  return String(output.hookEventName);
}

/**
 * The event named in what the entry prints on a session's first call, or `null` when it
 * prints nothing.
 *
 * Every shell this platform has runs it in a session of its own, and must exit 0 and
 * print the same thing.
 */
async function firedEvent(entry: Entry, cwd: string, input: string): Promise<string | null> {
  const events = await Promise.all(
    CODEX_SHELLS.map(async (shell) =>
      eventOf(shell, await runCodexLine(entry, shell, cwd, inSession(input, newSession()))),
    ),
  );
  expect(new Set(events).size).toBe(1);
  return events[0] ?? null;
}

// QFAI:EX-0001-0196-41
describe("the Codex reminder entries", { timeout: CODEX_SHELL_TEST_TIMEOUT }, () => {
  it("keep every program free of what a shell would expand or cut", async () => {
    const messages: unknown = JSON.parse(
      await readFile(path.join(repoRoot, SHIPPED_MESSAGES), "utf-8"),
    );
    for (const entry of await codexEntries()) {
      const { program } = partsOf(entry);
      // `$`, a backtick and `!` expand in `sh` or PowerShell, `%` in cmd.exe, and `"` would
      // end the quoted program in all of them. A doubled backslash is one backslash to `sh`
      // and two to the others.
      expect(program).not.toMatch(/[$`%!"]/);
      expect(program).not.toContain("\\\\");
      expectNoEmbeddedReminderText(program, messages);
      expect(entry.type).toBe("command");
      expect(entry.timeout).toBeGreaterThan(0);
      expect(entry.timeout).toBeLessThanOrEqual(30);
    }
  });

  it("run one line on every platform, each program finding the message file the same way", async () => {
    const entries = await codexEntries();
    // Codex runs `commandWindows` in place of `command` on Windows; with none, the same line runs.
    for (const entry of entries) expect(entry.commandWindows).toBeUndefined();

    const reader = partsOf(await codexEntry()).program;
    expect(reader.startsWith("try{") && reader.endsWith("}catch{}")).toBe(true);
    // The walk that finds the message file, up to where each program decides what to print.
    const locate = reader.slice("try{".length, reader.indexOf("if(r){"));
    expect(locate.length).toBeGreaterThan(100);
    for (const entry of entries) expect(partsOf(entry).program).toContain(locate);
  });

  it("stop looking for the message file at a nested checkout whose .git is a file", async () => {
    const entry = await codexEntry();
    await withProject(async (cwd) => {
      const nested = path.join(cwd, "vendor", "checkout");
      await mkdir(nested, { recursive: true });
      await writeFile(path.join(nested, ".git"), "gitdir: ../../.git/modules/checkout\n");
      const input = codexInput(SHELL_ACTIVE_PROMPT);
      expect(await firedEvent(entry, cwd, input)).toBe(EVENT);
      expect(await firedEvent(entry, nested, input)).toBeNull();
    });
  });
});

/** Repeated delivery is checked through invocation twenty-one. */
const PERIOD = 20;

async function fullContext(): Promise<string> {
  const messages = asRecord(
    JSON.parse(await readFile(path.join(repoRoot, SHIPPED_MESSAGES), "utf-8")),
    "messages",
  );
  const output = asRecord(asRecord(messages[KEY], KEY).hookSpecificOutput, "hookSpecificOutput");
  if (typeof output.additionalContext !== "string") throw new Error("no additionalContext");
  return output.additionalContext;
}

async function firedContext(
  entry: Entry,
  shell: CodexShell,
  cwd: string,
  input: string,
): Promise<string> {
  const result = await runCodexLine(entry, shell, cwd, input);
  expect(eventOf(shell, result)).toBe(EVENT);
  const envelope = asRecord(JSON.parse(result.stdout), "envelope");
  expect(envelope).not.toHaveProperty("briefContext");
  const output = asRecord(envelope.hookSpecificOutput, "hookSpecificOutput");
  if (typeof output.additionalContext !== "string") throw new Error("no additionalContext");
  return output.additionalContext;
}

describe("the Codex entry reminder repeats", { timeout: CODEX_SHELL_TEST_TIMEOUT }, () => {
  // QFAI:EX-0001-0196-55
  it.each(CODEX_SHELLS)("prints in full once, then a pointer, through %s", async (shell) => {
    const entry = await codexEntry();
    const full = await fullContext();
    await withProject(async (cwd) => {
      const input = inSession(codexInput("Fix the failing test"), newSession());
      expect(await firedContext(entry, shell, cwd, input)).toBe(full);
      for (let call = 2; call <= PERIOD + 1; call += 1) {
        expectPointer(await firedContext(entry, shell, cwd, input), full, REFERENCE);
      }
    });
  });

  // QFAI:EX-0001-0196-55
  it("isolates counters by session and agent", async () => {
    const entry = await codexEntry();
    const full = await fullContext();
    await withProject(async (cwd) => {
      const main = inSession(codexInput("Fix the failing test"), newSession());
      const helper = JSON.stringify({
        ...asRecord(JSON.parse(main), "input"),
        agent_id: "helper",
      });
      for (const input of [main, helper, inSession(main, newSession())]) {
        expect(await firedContext(entry, "sh", cwd, input)).toBe(full);
        expectPointer(await firedContext(entry, "sh", cwd, input), full, REFERENCE);
      }
    });
  });

  // QFAI:EX-0001-0196-55
  it("prints full context on every trigger without an identity", async () => {
    const entry = await codexEntry();
    const full = await fullContext();
    await withProject(async (cwd) => {
      const input = inSession(codexInput("Fix the failing test"), null);
      expect(await firedContext(entry, "sh", cwd, input)).toBe(full);
      expect(await firedContext(entry, "sh", cwd, input)).toBe(full);
    });
  });

  // QFAI:EX-0001-0196-55
  it("prints full context and exits zero when counter storage fails", async () => {
    const entry = await codexEntry();
    const full = await fullContext();
    await withProject(async (cwd) => {
      const session = newSession();
      const counter = path.join(os.tmpdir(), `qfai-reminder-${session}-main-${KEY}`);
      await mkdir(counter);
      try {
        const input = inSession(codexInput("Fix the failing test"), session);
        expect(await firedContext(entry, "sh", cwd, input)).toBe(full);
        expect(await firedContext(entry, "sh", cwd, input)).toBe(full);
      } finally {
        await rm(counter, { recursive: true, force: true });
      }
    });
  });
});
