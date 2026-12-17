/**
 * Assertions the hook suites share about reminder messages.
 *
 * Every hook entry reads its message from the reminder catalog at run time.
 * Each suite checks that contract the same way, so a change to the reminder
 * format lands here once and reaches every suite.
 */

import { expect } from "vitest";

/**
 * Asserts that `program` carries none of the catalog's message text.
 *
 * Checks each message's `additionalContext`, both as written and as escaped
 * inside a JSON string, because an entry that embedded a message would hold it
 * in one of those two forms.
 */
export function expectNoEmbeddedReminderText(program: string, messages: unknown): void {
  if (typeof messages !== "object" || messages === null) throw new Error("no reminder catalog");
  for (const message of Object.values(messages)) {
    if (typeof message !== "object" || message === null) throw new Error("invalid reminder");
    const output: unknown = Reflect.get(message, "hookSpecificOutput");
    const context: unknown =
      typeof output === "object" && output !== null
        ? Reflect.get(output, "additionalContext")
        : undefined;
    if (typeof context !== "string") continue;
    expect(program).not.toContain(context);
    expect(program).not.toContain(JSON.stringify(context).slice(1, -1));
  }
}
