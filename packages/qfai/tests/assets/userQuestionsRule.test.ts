/**
 * What the question-form rule says about reports, delegation and replies to a
 * waiting step.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { flat, sectionOf } from "../helpers/shippedAssistant.js";

// tests/assets/<this file> -> tests -> packages/qfai -> packages -> repo root
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

const QUESTION_RULES = [
  ".agents/rules/user-questions.md",
  "packages/qfai/assets/init/root/.agents/rules/user-questions.md",
];

function expectReportBoundary(instruction: string): void {
  const text = flat(instruction);
  expect(text).toMatch(
    /\bask (?:a question )?(?:only )?when\b.*\bnext step\b.*\b(?:needs?|requires?)\b.*\b(?:answer|fact)\b/i,
  );
  expect(text).toMatch(
    /\bbackground waiting\b.*\bcompletion-only reports?\b.*\bneed no question\b/i,
  );
  expect(text).toMatch(
    /\bcurrent state\b.*\b(?:awaited|awaiting) evidence or result\b.*\bresume condition\b/i,
  );
  expect(text).toMatch(
    /\b(?:do not|promise no)\b.*\b(?:automatic restart|unsupported automatic restart)\b/i,
  );
}

function expectAuthorizationBoundary(instruction: string): void {
  const text = flat(instruction);
  expect(text).toMatch(
    /\bdismissal\b.*\b(?:no response|silence)\b.*\b(?:neither|no|not)\b.*\banswer\b.*\bpermission\b/i,
  );
  expect(text).toMatch(
    /\b(?:existing|prior) delegation\b.*\b(?:authorize|cover)\b.*\broutine (?:option|choice)\b/i,
  );
  expect(text).toMatch(/\bhard-required fact\b/i);
  expect(text).toMatch(/\buncovered (?:mandatory )?approval\b|\bapproval\b.*\bdoes not cover\b/i);
  expect(text).toMatch(/\bcancellation\b.*\bexplicit tool blocks?\b/i);
}

describe("the question-form rule", () => {
  // QFAI:EX-0001-0196-26
  // QFAI:EX-0001-0196-57
  it.each(QUESTION_RULES)(
    "%s asks for required answers and reports waiting or completion without forced questions",
    async (rel) => {
      const rule = await readFile(path.join(repoRoot, rel), "utf-8");
      expectReportBoundary(sectionOf(rule, "## 6."));
    },
  );

  // QFAI:EX-0001-0196-58
  it.each(QUESTION_RULES)(
    "%s distinguishes prior delegation from answers and protected requirements",
    async (rel) => {
      const rule = flat(sectionOf(await readFile(path.join(repoRoot, rel), "utf-8"), "## 5."));
      expectAuthorizationBoundary(rule);
      expect(rule).toMatch(/agent's decision\b.*\bprior authorization\b/i);
      expect(rule).toMatch(/\bnever as the user's (?:selection|approval)\b/i);
      expect(rule).toMatch(/\bcontinue only work\b.*\bdoes not depend on it\b/i);
    },
  );

  // QFAI:EX-0001-0196-43
  // QFAI:EX-0001-0196-59
  it("leaves requested values and independent or mixed instructions to the qfai-run reply section", async () => {
    // The reply guidance lives where qfai-run reads it.
    const replies = flat(
      sectionOf(
        await readFile(
          path.join(
            repoRoot,
            "packages/qfai/assets/init/.qfai/assistant/skill/qfai-run/references/operator-screens.md",
          ),
          "utf-8",
        ),
        "## Replies to a waiting step",
      ),
    );
    expect(replies).toMatch(
      /Free text supplying the requested value is an answer to that waiting step/,
    );
    expect(replies).toMatch(/independent new request is planned/i);
    expect(replies).toMatch(/plan the independent request separately/i);
    expect(replies).toMatch(/Never treat an unrelated instruction as selection or approval/);
  });
});
