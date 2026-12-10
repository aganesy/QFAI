/**
 * Integration: what `/qfai-prototyping` does when a route plans it.
 *
 * Reads the shipped parent skill and its steps, and what they, the research protocol, the UI
 * research brief and the visual reference survey say about the UI research register.
 */
import { describe, expect, it } from "vitest";

import { loadBuiltInPlans } from "../../../src/core/workflow/plans.js";
import { routingOutcome } from "../../../src/core/workflow/routeDecision.js";
import { extraction } from "../../helpers/workflowExtraction.js";
import { flat, readShipped, sectionOf } from "../../helpers/shippedAssistant.js";

const PROTOTYPING_SCOPE_STEP = "step/prototyping-grill/STEP.md";
const UI_RESEARCH = "## UI research for uncovered screens";
const LOOP_STEP = "step/prototyping-loop/STEP.md";
const GENERATOR_PROMPT = "skill/qfai-prototyping/references/generator-prompt.md";
const REVIEWER_PROMPT = "skill/qfai-prototyping/references/reviewer-prompt.md";
const ENTRY_CHECK =
  "`.qfai/assistant/rule/shared-skill-operating-baseline.md#workflow-run-entry-check`";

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

describe("qfai-prototyping in a workflow run", () => {
  it("follows the entry check and cites it on one SKILL.md line", async () => {
    const body = await readShipped("skill/qfai-prototyping/SKILL.md");
    const citing = body
      .split("\n")
      .filter((line) =>
        line.includes("shared-skill-operating-baseline.md#workflow-run-entry-check"),
      );
    expect(citing).toHaveLength(1);
    expect(flat(body)).toContain(`Run the entry check of ${ENTRY_CHECK} first.`);
  });

  // QFAI:AC-0001-0204-03
  // QFAI:EX-0001-0204-03
  it("works only on the UI contracts that serve the bound flow and creates none", async () => {
    const text = await section(PROTOTYPING_SCOPE_STEP, "## Scope");
    expect(text).toMatch(
      /works only on the UI-bearing UI contracts that serve the business flow the work order's `target` binds/i,
    );
    expect(text).toMatch(
      /a contract serves a flow when one of its rules cites an example of one of that flow's stories/i,
    );
    expect(text).toMatch(
      /changes no UI contract that serves only another flow, and creates no contract/i,
    );
    expect(text).toMatch(/a standalone invocation still resolves every UI-bearing UI contract/i);
  });

  // QFAI:AC-0001-0204-04
  // QFAI:EX-0001-0204-04
  it("writes nothing and returns blocked when no UI contract serves the bound flow", async () => {
    const text = await section(PROTOTYPING_SCOPE_STEP, "## Scope");
    expect(text).toMatch(/writes no `DESIGN\.md`, no UI contract and no surface declaration/i);
    expect(text).toMatch(/\b(?:stop|stops|stopped)\b/iu);
    expect(text).toMatch(/missing UI (?:surface|contract)/iu);
    expect(text).toMatch(/bound (?:business )?flow/iu);
    expect(text).toMatch(/\b(?:session|stage) report\b|handoff/iu);
    expect(text).toMatch(/\boperator\b/iu);
    expect(text).toMatch(/resume.*contract.*serves.*bound flow/iu);
  });

  // QFAI:AC-0001-0204-05
  // QFAI:EX-0001-0204-05
  it("researches, before implementation, only the screen types and regions the catalogues do not cover", async () => {
    // Both readings of a change that adds screens reach a plan that runs the grill before it
    // implements anything.
    const addsScreens = [
      extraction({ intent: "feature", qualifiers: ["visual-open"] }),
      extraction({
        intent: "order",
        entryFlags: ["upstream"],
        qualifiers: ["settled-design", "new-screens"],
        signals: ["approved-record-task"],
        artifacts: ["spec", "contract", "ui", "code", "tests"],
      }),
    ];
    const plans = await loadBuiltInPlans();
    for (const reading of addsScreens) {
      const outcome = routingOutcome(reading);
      const route = "taken" in outcome ? outcome.taken.route : undefined;
      const steps = (plans.find((plan) => plan.route === route)?.stages ?? []).flatMap((stage) =>
        stage.steps.map((step) => `${stage.kind}:${step.name}`),
      );
      const grill = steps.indexOf("prototype:prototyping-grill");
      expect(grill, `${String(route)} runs the grill`).toBeGreaterThanOrEqual(0);
      expect(grill).toBeLessThan(steps.findIndex((step) => step.startsWith("implement:")));
    }

    const text = await section(PROTOTYPING_SCOPE_STEP, UI_RESEARCH);
    expect(text).toContain(
      "A screen the run adds is one in scope that has no route in `.qfai/prototype/final/index.html`.",
    );
    for (const catalogue of [
      "`.qfai/assistant/skill/qfai-sdd/references/business-ui-patterns.md`",
      "`.qfai/assistant/skill/qfai-sdd/references/marketing-ui-patterns.md`",
      "`Component catalogue` row of `<paths.contractsDir>/tech.md`",
      "`.qfai/catalog/components.yaml`",
    ]) {
      expect(text, catalogue).toContain(catalogue);
    }
    expect(text).toContain(
      "Each element and `structure` group the screen's UI contract declares is checked against the component catalogue",
    );
    expect(text).toContain("A screen or section that matches no entry is a gap.");
    expect(text).toContain(
      "A row that reads `none` or still holds its template placeholder, or a missing `components.yaml`, covers nothing.",
    );
    expect(text).toContain(
      "With one gap or more, run `.qfai/assistant/rule/research-first-protocol.md` before the session, scoped to UI and to the gaps alone: it researches no screen type and no component the project or the register already covers.",
    );
    expect(text).toContain(
      "records the check as one line per screen the run adds: `<ui-contract-id>/<screen>`, its type, and the pattern entry, component or register entry that covers each part, or the gap.",
    );
    const procedure = await section(PROTOTYPING_SCOPE_STEP, "## Procedure");
    expect(procedure.indexOf("Run the gap check")).toBeLessThan(
      procedure.indexOf("Run the session."),
    );
    expect(await section(PROTOTYPING_SCOPE_STEP, "## Writes")).toContain(
      "the gap check and, when it finds a gap, the `research_summary` and the `ui_research_brief` of",
    );
    expect(await section(PROTOTYPING_SCOPE_STEP, "## Gate")).toContain(
      "the stage report holds the gap check (or says the run adds no screen, as a `restyle` loop does), with a `research_summary` and a `ui_research_brief` when it found a gap, and the register holds an entry for each researched subject.",
    );
    const trigger = await section("rule/research-first-protocol.md", "## Trigger");
    expect(trigger).toContain(
      "`prototyping-grill` also triggers it, scoped to UI, when a run adds a screen whose type the project's pattern references do not cover, or that needs a component the project's component catalogues do not list, and no entry of the [UI research register](#ui-research-register) covers it.",
    );
    expect(trigger).toContain("the visual reference survey does not apply");
  });

  // QFAI:AC-0001-0204-05
  // QFAI:EX-0001-0204-06
  it("runs no research when the catalogues cover every screen the run adds", async () => {
    const text = await section(PROTOTYPING_SCOPE_STEP, UI_RESEARCH);
    expect(text).toContain("With no gap, run no research.");
    expect(text).toContain(
      "Root `DESIGN.md` holds the brand and its tokens and specifies no screen type or component, so it closes no gap;",
    );
    expect(text).toContain("A `restyle` loop adds no screen and skips this section.");
    const trigger = await section("rule/research-first-protocol.md", "## Trigger");
    expect(trigger).toContain("A run whose screens they all cover runs no research.");
  });

  // QFAI:AC-0001-0204-06
  // QFAI:EX-0001-0204-07
  it("passes no UI research when no gap-check line names a register entry", async () => {
    const findings = await section(LOOP_STEP, "## UI research findings");
    expect(findings).toContain(
      "The loop passes on the `finding` of each finding whose `action` is `adopt`, and nothing else from the entry. A `reject` or `defer` finding, such as one that contradicts root `DESIGN.md` or one nobody verified, reaches neither role, even where it shares a source with an adopted one.",
    );
    expect(findings).toContain(
      "only the findings of the entries its own line names; a screen whose line names no entry gets none.",
    );
    expect(findings).toContain(
      "The generator builds to those findings, and the reviewer receives the same findings.",
    );
    expect(findings).toContain(
      "With no entry named, and in a `restyle` loop, which adds no screen, the loop reads no register.",
    );
    expect(await section(LOOP_STEP, "## Reads")).toContain(
      "The UI research register entries the gap-check lines of `prototyping-grill` name",
    );
    expect(await section(LOOP_STEP, "## Procedure")).toContain(
      "the [UI research findings](#ui-research-findings) when a gap-check line names a register entry",
    );
    expect(await section(LOOP_STEP, "## Evaluator Inputs")).toContain(
      "The adopted findings of the [UI research findings](#ui-research-findings) for this lineage",
    );
    expect(await section(GENERATOR_PROMPT, "## Read order")).toContain(
      "UI research, only when the session agent passes it: the adopted findings of the UI research register entries for this lineage's screen type or components",
    );
    const reviewer = await section(REVIEWER_PROMPT, "## Inputs");
    expect(reviewer).toContain(
      "They are the reference for those parts alone, beside `## Session`, never over it",
    );
    expect(reviewer).toContain("A session row wins where the two disagree.");
    expect(reviewer).toContain(
      "That rule chooses among the grilling rows; the UI research below is a separate reference, for its own parts.",
    );
    expect(await section(PROTOTYPING_SCOPE_STEP, UI_RESEARCH)).toContain(
      "A researched gap's line names the register entry the research wrote.",
    );
  });
});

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
      "An entry with a source that no longer matches, or whose package the project pins nowhere, covers nothing, and its subject stays a gap.",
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
    expect(write).toContain(
      "the findings of a visual reference survey, which are adopted or rejected, or of a UI research brief, which may also be deferred",
    );
    expect(write).toContain(
      "a section-pattern finding under the screen type it serves, with its `action` and the sources the record gives for it",
    );
    expect(write).toContain(
      "Colour, typography and motion findings, which only the survey records, are points of `DESIGN.md` only.",
    );
  });

  // QFAI:EX-0001-0319-18
  it("writes the register entries even when DESIGN.md needs no change", async () => {
    expect(await section(DESIGN_STEP, "## Passes when")).toContain(
      "and the record holds no survey or brief finding outside colour, typography and motion that the UI research register does not already hold as written.",
    );
    expect(await section(DESIGN_STEP, "## Write the register entries")).toContain(
      "These entries are written even when `DESIGN.md` needs no change.",
    );
  });
});
