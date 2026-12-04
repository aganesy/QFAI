/**
 * Integration: what the shipped guidance says about the UI research register, the file later
 * prototype runs read instead of researching a covered subject again.
 *
 * Reads the shipped research protocol, the prototyping steps, the UI research brief, the visual
 * reference survey and the design step that writes `DESIGN.md`.
 */
import { describe, expect, it } from "vitest";

import { flat, readShipped, sectionOf } from "../../helpers/shippedAssistant.js";

const PROTOCOL = "rule/research-first-protocol.md";
const GRILL = "step/prototyping-grill/STEP.md";
const LOOP = "step/prototyping-loop/STEP.md";
const BRIEF = "rule/references/ui-research-brief.md";
const SURVEY = "rule/references/visual-reference-survey.md";
const DESIGN_STEP = "step/common-design-md/STEP.md";

async function section(file: string, heading: string): Promise<string> {
  const text = flat(sectionOf(await readShipped(file), heading));
  expect(text, `${file} has ${heading}`).not.toBe("");
  return text;
}

describe("the UI research register in the shipped guidance", () => {
  // QFAI:AC-0001-0319-01
  // QFAI:EX-0001-0319-01
  // QFAI:EX-0001-0319-02
  it("covers a gap with an entry only while its versioned sources match what the project pins", async () => {
    const grill = await section(GRILL, "## UI research for uncovered screens");
    expect(grill).toContain("Then read the UI research register, `.qfai/catalog/ui-research.yaml`");
    expect(grill).toContain(
      "is covered by that entry while each of its cited sources that records a `package` matches the version the project pins in its breaking part, as the protocol's Version Rule reads it.",
    );
    expect(grill).toContain(
      "An entry with a source that no longer matches covers nothing, and its subject stays a gap.",
    );
    const register = await section(PROTOCOL, "## UI research register");
    expect(register).toContain("as the [Version Rule](#version-rule) reads it");
    expect(register).toContain("or whose package the project pins nowhere, covers nothing");
  });

  // QFAI:AC-0001-0319-02
  // QFAI:EX-0001-0319-03
  it("fills the first four axes of the UI research brief for each gap it researches", async () => {
    const grill = await section(GRILL, "## UI research for uncovered screens");
    expect(grill).toContain(
      "the pattern, accessibility, catalogue and domain-analogues axes each with a finding and its sources, and the framework-idioms and locale axes as not applicable with the brief's reason.",
    );
    expect(await section(PROTOCOL, "## Trigger")).toContain(
      "fills the pattern, accessibility, catalogue and domain-analogues axes of `.qfai/assistant/rule/references/ui-research-brief.md` for each",
    );
  });

  // QFAI:AC-0001-0319-03
  // QFAI:EX-0001-0319-04
  it("writes what the gap research found to the register, replacing an entry for the same subject", async () => {
    const grill = await section(GRILL, "## UI research for uncovered screens");
    expect(grill).toContain("Each `reflection` entry's `finding` names the subject it answers");
    expect(grill).toContain(
      "write one register entry per researched subject, replacing an earlier entry with the same `subject`: every finding of its brief and reflection with its `action`, an applied reflection written as `adopt`",
    );
    expect(await section(GRILL, "## Writes")).toContain(
      "`.qfai/catalog/ui-research.yaml`, the UI research register",
    );
    const register = await section(PROTOCOL, "## UI research register");
    for (const field of [
      "subject:",
      "findings:",
      "source_ids:",
      "action: adopt # adopt | reject | defer",
      "sources:",
    ]) {
      expect(register, field).toContain(field);
    }
    expect(register).toContain(
      "A new source keeps its `id` unless the register holds it for another source, when it takes the next free one, and the findings cite the `id` it ends with.",
    );
  });

  // QFAI:AC-0001-0319-04
  // QFAI:EX-0001-0319-05
  it("passes each lineage only the adopted findings of the entries its own line names", async () => {
    const findings = await section(LOOP, "## UI research findings");
    expect(findings).toContain(
      "The loop reads those entries from `.qfai/catalog/ui-research.yaml` itself",
    );
    expect(findings).toContain(
      "A `reject` or `defer` finding, such as one that contradicts root `DESIGN.md` or one nobody verified, reaches neither role",
    );
    expect(findings).toContain(
      "only the findings of the entries its own line names; a screen whose line names no entry gets none.",
    );
  });

  // QFAI:AC-0001-0319-05
  // QFAI:EX-0001-0319-06
  it("lands discussion findings in DESIGN.md or the register, never in a UI contract", async () => {
    const land = await section(SURVEY, "## Where findings land");
    expect(land).toContain(
      "| `section-pattern`, `component`, `accessibility` | `register` | A finding of the UI research register entry",
    );
    expect(land).toContain("A UI contract gains no part for a finding.");
    expect(land).toContain(
      "whose `common-design-md` writes `DESIGN.md` and the register entries from it",
    );
    expect(await section(BRIEF, "## Record")).toContain(
      "What outlives the run is the subject's entry in the UI research register, `.qfai/catalog/ui-research.yaml`",
    );
    const write = await section(DESIGN_STEP, "## Write the register entries");
    expect(write).toContain(
      "each `section-pattern`, `component` and `accessibility` survey finding and each brief finding, one entry per screen type or component",
    );
    expect(write).toContain(
      "Colour, typography and motion findings, which only the survey records, are points of `DESIGN.md` only.",
    );
    expect(await section(DESIGN_STEP, "## Writes")).toContain("`.qfai/catalog/ui-research.yaml`");
    expect(land).toContain("so the register entries can be written from the record alone.");
    expect(write).toContain("a section-pattern finding under the screen type it serves");
  });
  // QFAI:EX-0001-0319-11
  // QFAI:EX-0001-0319-12
  it("treats a minor bump below 1.0, or a package pinned nowhere, as a source that no longer matches", async () => {
    expect(await section(PROTOCOL, "## Version Rule")).toContain(
      "in its breaking part: the major version, or the minor version below 1.0",
    );
    const register = await section(PROTOCOL, "## UI research register");
    expect(register).toContain("as the [Version Rule](#version-rule) reads it");
    expect(register).toContain("or whose package the project pins nowhere, covers nothing");
  });

  // QFAI:EX-0001-0319-13
  it("leaves the catalogue axis not applicable when tech.md names no catalogue", async () => {
    expect(await section(BRIEF, "## Axes")).toContain(
      "Axis 3 is not applicable when the `Component catalogue` row of `tech.md` names no catalogue.",
    );
  });

  // QFAI:EX-0001-0319-14
  it("gives an incoming source whose id the register holds for another source the next free id", async () => {
    expect(await section(PROTOCOL, "## UI research register")).toContain(
      "A new source keeps its `id` unless the register holds it for another source, when it takes the next free one, and the findings cite the `id` it ends with.",
    );
  });

  // QFAI:EX-0001-0319-15
  it("writes a rejected typography finding as a Don't point and rejected or deferred UI findings to the register", async () => {
    expect(flat(await readShipped(DESIGN_STEP))).toContain("its **Do** and **Don't**");
    const write = await section(DESIGN_STEP, "## Write the register entries");
    expect(write).toContain("a UI research brief, which may also be deferred");
    expect(write).toContain("with its `action` and the sources the record gives for it");
  });
});
