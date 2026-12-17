/**
 * The Claude Code hook entries `qfai init` seeds, and how they reach a project
 * that already has a `.claude/settings.json`. Codex's `.codex/hooks.json` has
 * the same table of groups and is merged by the same code.
 *
 * The root template copy is create-only, so a project with its own settings
 * file keeps it — and with it, none of the hooks the same run wrote for a fresh
 * project. So the entries are merged in as well, by the same shape
 * `ensureAgentEntryPointRules` uses for the rule section in `AGENTS.md`.
 *
 * The merge is narrow. It appends to the arrays under `hooks.<event>`, and it
 * rewrites a group in place only when the group is exactly one an earlier
 * release wrote. It never reorders or removes anything, and it refuses the whole
 * file rather than guess whenever a value has an unexpected shape: a settings
 * file is the project's own configuration, and a half-understood merge into it
 * is worse than leaving it alone and saying so.
 *
 * The decision is taken per group, not per file. A file-wide one would mean
 * that the moment a project carries any group, every group added afterwards
 * reaches it no longer — and a project that installed an earlier set is exactly
 * the one an upgrade is for.
 *
 * The template's `permissions.allow` entries are merged the same way: the ones
 * the project lacks are appended after its own, and nothing else under
 * `permissions` is touched. Claude Code accepts no wildcard for a skill name,
 * so the template lists each shipped skill.
 *
 * The groups carry no message text. Each runs a fixed reader over
 * `.agents/rules/reminders.json`, which `qfai init` refreshes wherever the
 * project has not edited it, so a changed message reaches an existing project
 * without this file changing at all.
 */

import { createHash } from "node:crypto";

/**
 * Identity of the group that sends a request naming no skill to `qfai-run`,
 * carried in its entry's spinner label.
 *
 * The merge decides per group, and it tells one group from another by the
 * markers its entries carry, so every group has a marker of its own.
 *
 * The host picks a skill from the request's wording, and may pick another one
 * or none. The hook is the one place the rule is stated, so it does not go
 * silent: the first eligible prompt of a session gets the full message and
 * every later one a one-line form, which also survives a compacted context.
 *
 * `UserPromptSubmit` rather than a session-start event: the program reads the
 * prompt, so a turn the host starts on its own does not use up the full
 * display. It stays silent when a line of the prompt opens with a
 * task-notification, wake-up or CI-monitor wrapper, or a system notification
 * header. The filter recognizes supplied prompt markers, not their origin. Any
 * other input, including none, prints the reminder.
 */
export const FREE_TEXT_ENTRY_HOOK_MARKER = "QFAI free-text entry reminder";

/**
 * Identity of the group that says, on every turn, that qfai is not installed in
 * this checkout.
 *
 * `npx qfai` walks up from the project, so a fresh clone or a nested worktree
 * with no install of its own resolves the copy a parent directory holds, which
 * may be an older version, or fetches one. The group's program looks for this
 * checkout's own launcher, up to its git root and no further, and prints the
 * remedy only where there is none. It starts from the `cwd` of the hook input,
 * the checkout the session works in, and from the project directory only when
 * the input names none: a session in a nested worktree has the main checkout as
 * its project directory. The Claude Code program skips a prompt with the same
 * notification markers as the free-text entry group: such a turn holds no request,
 * and the remedy already reached the session on the turn that did.
 */
export const INSTALL_CHECK_HOOK_MARKER = "QFAI install check reminder";

/** Where both the template and the project keep the file, relative to the root. */
export const CLAUDE_SETTINGS_RELATIVE_PATH = ".claude/settings.json";

/**
 * Where both the template and the project keep Codex's hook file.
 *
 * It has the same `hooks.<event>` table of groups as the Claude Code settings,
 * so the merge below serves both, and a group's identity is the same in both
 * files.
 */
export const CODEX_HOOKS_RELATIVE_PATH = ".codex/hooks.json";

export type ClaudeSettings = Record<string, unknown>;

/**
 * Every earlier spelling of a hook group the template still declares, as the
 * SHA-256 of `JSON.stringify(group)` read from the template that shipped it.
 *
 * Each ran a program that has since changed. A project that installed one keeps
 * that release's version for good unless the merge replaces it. A group that
 * hashes to one of these is text a release wrote and nobody changed, so it takes
 * the template's group of the same identity; any other content under that
 * identity is the project's. A project can skip releases, so every spelling that
 * shipped stays listed.
 */
const SUPERSEDED_HOOK_GROUPS: ReadonlySet<string> = new Set([
  // Codex free-text entry: the group whose Windows line ran only under `cmd.exe`
  "143a27e53eb0cace36d4079b931a48c5e057a44e8aa0c11064f018aa7bd74128",
  // free-text entry: the program that read no input, before it skipped automated turns
  "8ed926315594cbe69d000b754cbf4e67cedf3cdcaab82d60fdee20adcd6cc16e",
  // free-text entry: the full-only group in `.claude/settings.json`, then in `.codex/hooks.json`,
  // before the first full, then brief reminders
  "3091e6649c6784eb9dbc016d01ef8843d1f61ae8444a37c862645952c85879a8",
  "a799d5be256ceaedff7250619e25eef2683bf88b0bcdcf19225e56fc8926a064",
  // free-text entry: the Claude Code group before CI-monitor notifications were excluded
  "efe8ac5d03228600cd80eb832c8be192d4350e6080e2e794b2708d69ba2e2666",
  // free-text entry: the group in `.claude/settings.json`, then in `.codex/hooks.json`, before the
  // session counter was created atomically
  "68808419bc25201bdcce1a3281825383a7468fd766ee62b7e0f7ee4c4c93f0f1",
  "133674358fb09676d3ecd3bedcc45988df375365d99bb3e0af7a191045aa3342",
  // install check: the program that judged the project directory, not the session's working directory
  "450e2cc202904e46053c08e55744a6cc665cfe9492b4939865e724e66770b3b5",
  // install check: the Claude Code program that printed on a task notification, a wake-up, a
  // CI-monitor event and a system notification
  "35fb2a26376f56dcc8efe3a4dabc802b3c32f94e59edc5648df39a15fef578a7",
]);

export type HookMergeResult =
  /**
   * The project file gained or refreshed groups or permission entries. `events`
   * names the hook events touched, `permissionsAdded` says whether entries were
   * appended to `permissions.allow`, and `edited` names the groups left alone
   * because the project changed them.
   */
  | {
      readonly outcome: "merged";
      readonly settings: ClaudeSettings;
      readonly events: readonly string[];
      readonly permissionsAdded: boolean;
      readonly edited: readonly string[];
    }
  /** The project already carries every group and entry the template declares. */
  | { readonly outcome: "already-present"; readonly edited: readonly string[] }
  /** Nothing was changed; `reason` says what could not be read. */
  | { readonly outcome: "unreadable"; readonly reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * `Array.isArray` with the element type stated.
 *
 * The built-in narrows an `unknown` to `any[]`, which makes every read of an
 * element untyped from there on. Naming the elements `unknown` keeps them
 * something the compiler still asks about.
 */
function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

/** The parsed object, or `null` when the text is not JSON or not an object. */
function parseSettings(text: string): ClaudeSettings | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  return isRecord(parsed) ? parsed : null;
}

/** The `hooks` table of a settings object, or `null` when it is absent or malformed. */
function hooksTable(settings: ClaudeSettings): Record<string, unknown> | null | undefined {
  const hooks = settings.hooks;
  if (hooks === undefined) {
    return undefined;
  }
  return isRecord(hooks) ? hooks : null;
}

/**
 * A hook group's identity for the merge: the `statusMessage` values its entries
 * carry, sorted, as a string that can be compared.
 *
 * Identity rests on the markers rather than on the group's whole content
 * because the rest of a group is the part a project may reasonably have
 * touched, and re-appending a group someone adjusted would leave the project
 * running two of them. The markers are the part that says which group this is.
 *
 * `null` when the group carries no marker at all, which is a group this merge
 * cannot recognise on a later run.
 */
function groupIdentity(group: unknown): string | null {
  if (!isRecord(group) || !isUnknownArray(group.hooks)) {
    return null;
  }
  const markers: string[] = [];
  for (const entry of group.hooks) {
    if (isRecord(entry) && typeof entry.statusMessage === "string") {
      markers.push(entry.statusMessage);
    }
  }
  return markers.length === 0 ? null : JSON.stringify(markers.sort());
}

/** The identities of the groups already under one event. */
function carriedIdentities(groups: readonly unknown[]): Set<string> {
  const carried = new Set<string>();
  for (const group of groups) {
    const identity = groupIdentity(group);
    if (identity !== null) {
      carried.add(identity);
    }
  }
  return carried;
}

/** The hook groups the template declares, by event, or `null` when the template is malformed. */
function templateGroups(templateText: string): Map<string, readonly unknown[]> | null {
  const template = parseSettings(templateText);
  if (template === null) {
    return null;
  }
  const hooks = hooksTable(template);
  if (hooks === undefined || hooks === null) {
    return null;
  }
  const byEvent = new Map<string, readonly unknown[]>();
  for (const [event, groups] of Object.entries(hooks)) {
    if (!isUnknownArray(groups) || groups.length === 0) {
      return null;
    }
    byEvent.set(event, groups);
  }
  return byEvent.size === 0 ? null : byEvent;
}

/**
 * `existingText` with the template's hook groups added, and each group an
 * earlier release wrote replaced by this release's.
 *
 * The result is a fresh object; the caller serializes it. Both inputs are read
 * as text rather than as objects so a project file that is not JSON at all is
 * an answer this function gives, not an exception the caller has to catch.
 */
export function mergeDocumentationClarityHooks(
  existingText: string,
  templateText: string,
): HookMergeResult {
  const groupsByEvent = templateGroups(templateText);
  if (groupsByEvent === null) {
    return { outcome: "unreadable", reason: "the shipped template declares no hooks" };
  }

  const existing = parseSettings(existingText);
  if (existing === null) {
    return { outcome: "unreadable", reason: "the project settings file is not a JSON object" };
  }

  const existingHooks = hooksTable(existing);
  if (existingHooks === null) {
    return {
      outcome: "unreadable",
      reason: "`hooks` in the project settings file is not an object",
    };
  }

  const merged: ClaudeSettings = structuredClone(existing);
  const mergedHooks: Record<string, unknown> = isRecord(merged.hooks) ? merged.hooks : {};
  const events: string[] = [];
  const edited: string[] = [];

  for (const [event, groups] of groupsByEvent) {
    const current = mergedHooks[event];
    if (current !== undefined && !isUnknownArray(current)) {
      return { outcome: "unreadable", reason: `\`hooks.${event}\` is not an array` };
    }
    const shipped = shippedByIdentity(groups);
    if (shipped === null) {
      return {
        outcome: "unreadable",
        reason: `a \`hooks.${event}\` group in the shipped template carries no status message`,
      };
    }
    const refreshed = refreshEvent(event, current ?? [], shipped, edited);
    if (refreshed !== null) {
      mergedHooks[event] = refreshed;
      events.push(event);
    }
  }

  const allowed = addAllowedEntries(merged, shippedAllowEntries(templateText));
  if (typeof allowed === "string") return { outcome: "unreadable", reason: allowed };

  if (events.length === 0 && !allowed) {
    return { outcome: "already-present", edited };
  }
  merged.hooks = mergedHooks;
  return { outcome: "merged", settings: merged, events, permissionsAdded: allowed, edited };
}

/** The `permissions.allow` strings the template declares, none when it declares no list. */
function shippedAllowEntries(templateText: string): readonly string[] {
  const permissions = parseSettings(templateText)?.permissions;
  const allow = isRecord(permissions) ? permissions.allow : undefined;
  return isUnknownArray(allow) ? allow.filter((entry) => typeof entry === "string") : [];
}

/**
 * Appends the shipped entries the project lacks to `merged.permissions.allow`.
 *
 * The project's own entries keep their order and every other key of
 * `permissions` is left as it is. Returns whether anything was added, or the
 * reason the project's value cannot be read, which refuses the whole file the
 * way an unreadable `hooks` value does.
 */
function addAllowedEntries(merged: ClaudeSettings, shipped: readonly string[]): boolean | string {
  if (shipped.length === 0) return false;
  const permissions = merged.permissions === undefined ? {} : merged.permissions;
  if (!isRecord(permissions)) return "`permissions` in the project settings file is not an object";
  const allow = permissions.allow === undefined ? [] : permissions.allow;
  if (!isUnknownArray(allow)) return "`permissions.allow` is not an array";
  const missing = shipped.filter((entry) => !allow.includes(entry));
  if (missing.length === 0) return false;
  merged.permissions = { ...permissions, allow: [...allow, ...missing] };
  return true;
}

/** The template's groups for one event by identity, or `null` when one has no marker. */
function shippedByIdentity(groups: readonly unknown[]): Map<string, unknown> | null {
  const shipped = new Map<string, unknown>();
  for (const group of groups) {
    const identity = groupIdentity(group);
    if (identity === null) return null;
    shipped.set(identity, group);
  }
  return shipped;
}

/**
 * One event's groups brought to the template, or `null` when nothing changed.
 *
 * A group the template also declares is replaced in place when it is exactly
 * one an earlier release wrote, and added to `edited` when it is anything
 * else. A template group the project has no group for is appended.
 */
function refreshEvent(
  event: string,
  current: readonly unknown[],
  shipped: ReadonlyMap<string, unknown>,
  edited: string[],
): unknown[] | null {
  const refreshed = [...current];
  let touched = false;
  for (const [index, group] of refreshed.entries()) {
    const identity = groupIdentity(group);
    const release = identity === null ? undefined : shipped.get(identity);
    if (identity === null || release === undefined) continue;
    if (JSON.stringify(group) === JSON.stringify(release)) continue;
    if (SUPERSEDED_HOOK_GROUPS.has(groupDigest(group))) {
      refreshed[index] = structuredClone(release);
      touched = true;
    } else {
      edited.push(groupLabel(event, identity));
    }
  }

  const carried = carriedIdentities(refreshed);
  for (const [identity, group] of shipped) {
    if (!carried.has(identity)) {
      refreshed.push(structuredClone(group));
      touched = true;
    }
  }
  return touched ? refreshed : null;
}

function groupDigest(group: unknown): string {
  return createHash("sha256").update(JSON.stringify(group)).digest("hex");
}

/**
 * How the run output names a group: its event and its markers.
 *
 * Built from the template's identity, never from the project's own text, so
 * nothing the project wrote reaches the terminal through it.
 */
function groupLabel(event: string, identity: string): string {
  const markers: unknown = JSON.parse(identity);
  const names = isUnknownArray(markers) ? [...new Set(markers.map(String))] : [];
  return `${event} "${names.join('", "')}"`;
}

/** The text to write back: two-space JSON with a trailing newline. */
export function serializeClaudeSettings(settings: ClaudeSettings): string {
  return `${JSON.stringify(settings, null, 2)}\n`;
}
