import { HOOK_STATUS as RELEASE_MERGE_HOOK_STATUS } from "../../../../scripts/release-merge-ask.mjs";

/**
 * Removes the release-merge check this repository alone carries (`releaseMergeAsk.test.ts`) before
 * comparing reminder settings. An event left with no group is dropped, as the shipped file has none.
 */
export function reminderSettings(text: string): string {
  const value: unknown = JSON.parse(text);
  if (!object(value) || !object(value.hooks)) throw new Error("Settings have no hooks.");
  const hooks = Object.fromEntries(
    Object.entries(value.hooks)
      .map(([event, groups]): [string, unknown] => [
        event,
        Array.isArray(groups) ? groups.filter((group) => !isReleaseMergeGroup(group)) : groups,
      ])
      .filter(([, groups]) => !Array.isArray(groups) || groups.length > 0),
  );
  return JSON.stringify({ ...value, hooks }, null, 2) + "\n";
}

function isReleaseMergeGroup(group: unknown): boolean {
  return (
    object(group) &&
    Array.isArray(group.hooks) &&
    group.hooks.some(
      (hook: unknown) => object(hook) && hook.statusMessage === RELEASE_MERGE_HOOK_STATUS,
    )
  );
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
