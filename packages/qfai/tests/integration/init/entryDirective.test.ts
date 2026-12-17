/**
 * Integration: init puts the sentence that sends a change request to `qfai-run` into `AGENTS.md`
 * inside the managed rules section, whether it seeds the file or appends the section to one the
 * project owns, and leaves a file that already has the section, and every line the project wrote,
 * as written.
 */
// QFAI:AC-0001-0196-03
import { access, lstat, readFile, readlink, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { initQuietly, withEmptyRepo } from "./upgradeStates.js";

const CLAUDE_MD_LINE =
  "If this project has a CLAUDE.md or CLAUDE.local.md, add the line @AGENTS.md to it: Claude Code reads that file instead of AGENTS.md, and qfai init does not write either.";

const ENTRY_POINTS = ["AGENTS.md"];
const PROJECT_TEXT = "# Project rules\n\nKeep every original byte.\n";
// The sentence the managed rules section carries.
const ENTRY_SENTENCE =
  "For a request that changes tracked files and names no skill, invoke `qfai-run` before any edit. Answer a question, and run an investigation or an operation such as a push, directly.";
const SECTION_BEGIN = "<!-- qfai:cross-ai-rules:start -->";
const SECTION_END = "<!-- qfai:cross-ai-rules:end -->";
// The line that earlier releases seeded, kept as they wrote it.
const EARLIER_LINE =
  "Send a first free-text change request to the `qfai-run` skill, which takes it through `npx qfai workflow` to completion.";

const namesRun = (line: string): boolean => line.includes("`qfai-run`");
const isReviewDirective = (line: string): boolean =>
  line.startsWith("Read `REVIEW.md` before reviewing a pull request");

/** The lines of `text` between the managed section's markers. */
function sectionLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  return lines.slice(lines.indexOf(SECTION_BEGIN) + 1, lines.indexOf(SECTION_END));
}

async function read(root: string, name: string): Promise<string> {
  return readFile(path.join(root, name), "utf-8");
}

async function writeEntryPoints(root: string, text: string): Promise<void> {
  for (const name of ENTRY_POINTS) await writeFile(path.join(root, name), text, "utf-8");
}

/** Plain init over entry points holding `text`; what each file holds afterwards. */
async function entryPointsAfterInit(root: string, text: string): Promise<string[]> {
  await writeEntryPoints(root, text);
  await initQuietly(root);
  return Promise.all(ENTRY_POINTS.map((name) => read(root, name)));
}

// QFAI:EX-0001-0196-05
// QFAI:EX-0001-0196-06
// QFAI:EX-0001-0196-07
// QFAI:EX-0001-0196-08
// QFAI:EX-0001-0196-09
describe("the entry line", () => {
  it("Fresh init: AGENTS.md carries the entry sentence once, inside the managed section", async () => {
    await withEmptyRepo(async (root) => {
      await initQuietly(root);
      for (const name of ENTRY_POINTS) {
        const text = await read(root, name);
        const lines = text.split(/\r?\n/);
        expect(lines.filter(namesRun), `${name} names qfai-run once`).toEqual([ENTRY_SENTENCE]);
        expect(sectionLines(text), `${name} holds it inside the section`).toContain(ENTRY_SENTENCE);
        expect((lines[0] ?? "").startsWith("# "), `${name} opens with its heading`).toBe(true);
      }
    });
  });

  it("Existing CRLF entry points keep every byte and gain the sentence with the section", async () => {
    await withEmptyRepo(async (root) => {
      const original = PROJECT_TEXT.replace(/\n/g, "\r\n");
      for (const after of await entryPointsAfterInit(root, original)) {
        expect(after.startsWith(original), "the project's bytes stay first").toBe(true);
        expect(after.split(/\r?\n/).filter(namesRun)).toEqual([ENTRY_SENTENCE]);
        expect(sectionLines(after)).toContain(ENTRY_SENTENCE);
      }
    });
  });

  it("A file that already has the section is left as it is", async () => {
    await withEmptyRepo(async (root) => {
      await initQuietly(root);
      for (const name of ENTRY_POINTS) {
        const seeded = await read(root, name);
        const edited = seeded.replace(ENTRY_SENTENCE, "Our own entry rule.");
        expect(edited).not.toBe(seeded);
        await writeFile(path.join(root, name), edited, "utf-8");
        await initQuietly(root);
        expect(await read(root, name), `${name} keeps the project's edit`).toBe(edited);
      }
    });
  });

  it("One entry sentence with or without REVIEW.md; the review directive only with it", async () => {
    for (const withReview of [false, true]) {
      await withEmptyRepo(async (root) => {
        await writeEntryPoints(root, PROJECT_TEXT);
        if (withReview) await writeFile(path.join(root, "REVIEW.md"), "# Review\n", "utf-8");
        await initQuietly(root);
        for (const name of ENTRY_POINTS) {
          const lines = (await read(root, name)).split(/\r?\n/);
          expect(lines.filter(namesRun), `${name} carries the entry sentence once`).toEqual([
            ENTRY_SENTENCE,
          ]);
          expect(
            lines.filter(isReviewDirective),
            `${name} carries the review directive only with REVIEW.md`,
          ).toHaveLength(withReview ? 1 : 0);
        }
      });
    }
  });

  it("A line an earlier init wrote stays as it is, on top or inside a fence", async () => {
    await withEmptyRepo(async (root) => {
      const text = `${EARLIER_LINE}\n${PROJECT_TEXT}`;
      for (const after of await entryPointsAfterInit(root, text)) {
        expect(after.startsWith(text), "the earlier line and the project text stay first").toBe(
          true,
        );
        expect(after.split("\n").filter(namesRun)).toEqual([EARLIER_LINE, ENTRY_SENTENCE]);
      }
      const again = await Promise.all(ENTRY_POINTS.map((name) => read(root, name)));
      await initQuietly(root);
      expect(await Promise.all(ENTRY_POINTS.map((name) => read(root, name)))).toEqual(again);
    });
    await withEmptyRepo(async (root) => {
      const fence = `\`\`\`md\n${EARLIER_LINE}\n\`\`\`\n`;
      await writeFile(path.join(root, "AGENTS.md"), `# Notes\n\n${fence}`, "utf-8");
      await initQuietly(root);
      const after = await read(root, "AGENTS.md");
      expect(after.startsWith(`# Notes\n\n${fence}`), "the fenced copy is unchanged").toBe(true);
      expect(after.split("\n").filter(namesRun)).toEqual([EARLIER_LINE, ENTRY_SENTENCE]);
    });
  });

  it("An earlier line is kept once when REVIEW.md makes init prepend the review directive", async () => {
    await withEmptyRepo(async (root) => {
      await writeFile(path.join(root, "REVIEW.md"), "# Review\n", "utf-8");
      const text = `${EARLIER_LINE}\n${PROJECT_TEXT}`;
      for (const after of await entryPointsAfterInit(root, text)) {
        const lines = after.split("\n");
        expect(lines.filter(isReviewDirective)).toHaveLength(1);
        expect(lines.filter((line) => line === EARLIER_LINE)).toHaveLength(1);
        expect(after.includes(`${EARLIER_LINE}\n${PROJECT_TEXT}`), "kept as written").toBe(true);
      }
    });
  });

  it("A symlinked AGENTS.md is refused and its target gains no line", async () => {
    await withEmptyRepo(async (root) => {
      const target = path.join(root, "shared.md");
      await writeFile(target, PROJECT_TEXT, "utf-8");
      await symlink("shared.md", path.join(root, "AGENTS.md"), "file");
      const report = await initQuietly(root);

      const refusal = report.split("\n").find((line) => line.includes("AGENTS.md"));
      expect(refusal, "the output names AGENTS.md").toBeDefined();
      expect(refusal).toMatch(/symbolic link/);
      expect((await lstat(path.join(root, "AGENTS.md"))).isSymbolicLink()).toBe(true);
      expect(await readlink(path.join(root, "AGENTS.md"))).toBe("shared.md");
      expect(await readFile(target, "utf-8")).toBe(PROJECT_TEXT);
    });
  });
});

describe("the CLAUDE.md line", () => {
  const claudeLines = (output: string): string[] =>
    output.split(/\r?\n/).filter((line) => line.includes("CLAUDE.md"));

  // QFAI:EX-0001-0196-75
  it("Init prints it once whether or not CLAUDE.md exists, and leaves CLAUDE.md alone", async () => {
    await withEmptyRepo(async (root) => {
      expect(claudeLines(await initQuietly(root))).toEqual([CLAUDE_MD_LINE]);
      await expect(access(path.join(root, "CLAUDE.md"))).rejects.toThrow();

      await writeFile(path.join(root, "CLAUDE.md"), PROJECT_TEXT, "utf-8");
      expect(claudeLines(await initQuietly(root))).toEqual([CLAUDE_MD_LINE]);
      expect(claudeLines(await initQuietly(root, false, true, true))).toEqual([CLAUDE_MD_LINE]);
      expect(await read(root, "CLAUDE.md")).toBe(PROJECT_TEXT);
    });
  });
});
