/**
 * The handoff offers the user's corrections as rules.
 *
 * The step is run by the `/qfai-prototyping` skill with the user, so the
 * shipped step and the register rules are the behaviour under test.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
  "..",
);
const TREES = ["packages/qfai/assets/init/.qfai/assistant", ".qfai/assistant"];

/** Wrap-tolerant text: a rule is matched as one sentence, not by its wrap column. */
const flat = (text: string): string => text.replace(/\s*\n\s*/g, " ");

const read = async (tree: string, relative: string): Promise<string> =>
  flat(await readFile(path.join(repoRoot, tree, relative), "utf-8"));

describe.each(TREES)("%s", (tree) => {
  // QFAI:AC-0001-0320-01
  // QFAI:EX-0001-0320-01
  // QFAI:EX-0001-0320-02
  // QFAI:EX-0001-0320-03
  // QFAI:EX-0001-0320-04
  it("takes as candidates the recorded requests no review had listed and that would recur", async () => {
    const handoff = await read(tree, "step/prototyping-handoff/STEP.md");
    const loop = await read(tree, "step/prototyping-loop/STEP.md");

    expect(loop).toContain(
      "When the answer asks for a change, a different design, a combination or a rejection, also append one `request` line to `progress.md`: the `iter-NN` it answered and the user's words, quoted.",
    );
    expect(handoff).toContain(
      "A request is a candidate when no review of the iteration it answered, each variant's included, listed a blocking finding, layout anti-pattern or `DESIGN.md` violation for the same thing.",
    );
    expect(handoff).toContain(
      "Drop a candidate that concerns only this screen's content or data, and one root `DESIGN.md` already states.",
    );
    expect(handoff).toContain(
      "A rule that needs a token value `DESIGN.md` does not declare, or that contradicts a line or token it holds, is no candidate: the completion report names it as a `DESIGN.md` change.",
    );
  });

  // QFAI:AC-0001-0320-02
  // QFAI:EX-0001-0320-05
  // QFAI:EX-0001-0320-06
  // QFAI:EX-0001-0320-07
  // QFAI:EX-0001-0320-08
  it("asks once, as one sort, in every loop, and asks nothing without a candidate", async () => {
    const handoff = await read(tree, "step/prototyping-handoff/STEP.md");
    const skill = await read(tree, "skill/qfai-prototyping/SKILL.md");

    expect(handoff).toContain(
      "This section runs in every loop, a `restyle` and a scoped run included.",
    );
    expect(handoff).toContain(
      "Put every candidate as one sort, as `.agents/rules/reply-forms.md` says, with the columns `keep` and `drop`.",
    );
    expect(handoff).toContain(
      "Each item shows the rule as it would be written, where it would go, and the request it came from.",
    );
    expect(handoff).toContain(
      "An item the reply does not place is dropped, and a reply that ends the asking drops every item; the handoff already written stands.",
    );
    expect(handoff).toContain("With no candidate, ask nothing.");
    expect(handoff).toContain("**Write what the user kept, and nothing else.**");
    expect(skill).toContain(
      "which of the user's corrections to keep as rules — before root `DESIGN.md` or the UI research register is written, because a rule binds later runs",
    );
  });

  // QFAI:AC-0001-0320-03
  // QFAI:EX-0001-0320-09
  // QFAI:EX-0001-0320-10
  it("writes every other kept rule as one Do or Don't line and changes no token", async () => {
    const handoff = await read(tree, "step/prototyping-handoff/STEP.md");
    const designStep = await read(tree, "step/common-design-md/STEP.md");
    const skill = await read(tree, "skill/qfai-prototyping/SKILL.md");

    expect(handoff).toContain(
      "Every other rule, such as one about colour, typography, spacing, shape, motion or tone, or one that holds for every screen: a **Do** line, or a **Don't** line for what the user turned down, in the `# Brand Philosophy` body of root `DESIGN.md`.",
    );
    expect(handoff).toContain(
      "`DESIGN.md`: add the line under the `## Do` or `## Don't` heading of the body, adding the heading when the body has none. Change no token, no front matter and no other line.",
    );
    expect(handoff).toContain(
      "This is the one place a prototyping run writes root `DESIGN.md`, and it runs only after the user confirmed the prototype.",
    );
    expect(designStep).toContain(
      "`prototyping-handoff` adds the **Do** and **Don't** lines the user chose to keep from their corrections, and changes no token.",
    );
    expect(skill).toContain(
      "After the user confirms, `prototyping-handoff` asks which of their corrections to keep as rules, and writes the kept ones to root `DESIGN.md`, as **Do** and **Don't** lines, and to that register.",
    );
  });

  // QFAI:AC-0001-0320-04
  // QFAI:EX-0001-0320-11
  // QFAI:EX-0001-0320-12
  it("writes a kept screen type or component rule as an adopted register finding", async () => {
    const handoff = await read(tree, "step/prototyping-handoff/STEP.md");
    const protocol = await read(tree, "rule/research-first-protocol.md");

    expect(handoff).toContain(
      "The register: add the finding to the entry with that `subject`, keeping the entry's other findings, or write a new entry when there is none,",
    );
    expect(handoff).toContain(
      "Its `action` is `adopt`, and its `reason` opens with `User correction:` and gives the request.",
    );
    expect(handoff).toContain(
      "Its source is `primary`: `title` is `User correction to a prototype`, `locator` names the screen the user corrected as `<ui-contract-id>/<screen>`, or the live route in a `restyle` loop, and `observed` is the day of the reply, as `YYYY-MM-DD`.",
    );
    expect(protocol).toContain(
      "A finding whose `reason` opens with `User correction:` is a user-correction finding.",
    );
  });

  // QFAI:AC-0001-0320-04
  // QFAI:EX-0001-0320-13
  // QFAI:EX-0001-0320-14
  it("researches a subject whose entry holds only corrections, and keeps them on replacement", async () => {
    const protocol = await read(tree, "rule/research-first-protocol.md");
    const grill = await read(tree, "step/prototyping-grill/STEP.md");
    const designStep = await read(tree, "step/common-design-md/STEP.md");

    expect(protocol).toContain(
      "An entry whose every finding is a user-correction finding covers nothing: the subject is still researched.",
    );
    expect(protocol).toContain(
      "A new entry replaces an earlier one with the same `subject`, and keeps that entry's user-correction findings.",
    );
    expect(grill).toContain(
      "So does an entry that holds only user-correction findings, which the protocol's register section defines.",
    );
    expect(grill).toContain(
      "The new entry keeps the user-correction findings of the one it replaces. A research finding that contradicts one of them is `reject`.",
    );
    expect(designStep).toContain(
      "replacing an earlier entry with the same `subject` and keeping that entry's user-correction findings.",
    );
  });

  // QFAI:AC-0001-0320-05
  // QFAI:EX-0001-0320-15
  it("names an entry holding a kept finding for every screen in scope, gap or not", async () => {
    const grill = await read(tree, "step/prototyping-grill/STEP.md");
    const loop = await read(tree, "step/prototyping-loop/STEP.md");

    expect(grill).toContain(
      "For each screen in scope, added or not, the check also names the register entry whose `subject` is the screen's type or one of its components when that entry holds a user-correction finding, and the report records one line for that screen even when the run adds none.",
    );
    expect(loop).toContain(
      "A user-correction finding of a named entry is always `adopt`, and is passed on like any other adopted finding.",
    );
  });
});
