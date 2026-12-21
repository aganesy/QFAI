/**
 * Integration: the `qfai-implement` steps the plans add, the diagnosis verdicts, and the surface
 * alignment `implement-tdd` takes on.
 *
 * Reads the shipped `STEP.md` files and the skill that lists them. What the
 * workflow core accepts from a result is not this module's.
 */
import { describe, expect, it } from "vitest";
import {
  flat,
  frontMatterOf,
  readShipped,
  rowOf,
  sectionOf,
  shippedExists,
  skillSteps,
} from "../../helpers/shippedAssistant.js";

/** Each step the plans add to `qfai-implement`, with the review profile it carries: none of its own. */
const ROUTE_STEPS: Record<string, string> = {
  "implement-bisect": "default",
  "implement-revert": "default",
  "implement-minimize": "default",
  "implement-stress-harness": "default",
  "implement-oracle-parity": "default",
  "implement-benchmark": "default",
  "implement-refactor": "default",
  "implement-retire": "default",
  "implement-sweep": "default",
  "implement-quarantine": "default",
  "implement-dep-bump": "default",
  "implement-tooling": "default",
  "implement-backport": "default",
};

const VERDICTS = [
  "missing-test",
  "defective-test",
  "regression",
  "expectation-differs",
  "as-specified",
  "not-ours",
  "duplicate",
  "needs-info",
  "surface-conflict",
  "check-gap",
  "product-race",
];

async function stepText(name: string): Promise<string> {
  const text = await readShipped(`step/${name}/STEP.md`);
  expect(text, `${name} is shipped`).not.toBe("");
  return text;
}

describe("the steps the plans add to qfai-implement", () => {
  // QFAI:AC-0001-0200-02
  // QFAI:EX-0001-0200-02
  it("lists each one, owned by qfai-implement", async () => {
    const owned = await skillSteps("qfai-implement");
    const skill = await readShipped("skill/qfai-implement/SKILL.md");
    for (const name of Object.keys(ROUTE_STEPS)) {
      expect(owned, name).toContain(name);
      expect(rowOf(skill, `| \`${name}\``), name).toContain(`.qfai/assistant/step/${name}/STEP.md`);
      const front = frontMatterOf(await stepText(name));
      expect([front.name, front.owner], name).toEqual([name, "qfai-implement"]);
    }
  });

  // QFAI:AC-0001-0200-02
  // QFAI:EX-0001-0200-02
  it("lists implement-settled-edit as a step the plan runs before scaffold and TDD, not instead of them", async () => {
    expect(await skillSteps("qfai-implement")).toContain("implement-settled-edit");
    const skill = await readShipped("skill/qfai-implement/SKILL.md");
    expect(rowOf(skill, "| `implement-settled-edit`")).toBe("");
    expect(flat(skill)).toMatch(
      /Where a delegated release reported a hand-made edit to make, the plan runs `implement-settled-edit` \(`\.qfai\/assistant\/step\/implement-settled-edit\/STEP\.md`\) before `implement-scaffold` and `implement-tdd`\. It makes that edit and passes on any other request/,
    );
    const front = frontMatterOf(await stepText("implement-settled-edit"));
    expect([front.name, front.owner]).toEqual(["implement-settled-edit", "qfai-implement"]);
  });

  // QFAI:AC-0001-0200-02
  // QFAI:EX-0001-0200-02
  it("changes no tracked file in the steps that only observe", async () => {
    for (const name of ["implement-bisect", "implement-minimize", "implement-benchmark"]) {
      const written = flat(sectionOf(await stepText(name), "## What it writes"));
      expect(written, name).toMatch(/the step changes no file git tracks/i);
      expect(written, name).toMatch(/the stage report holds/i);
    }
    for (const name of ["implement-stress-harness", "implement-oracle-parity"]) {
      expect(flat(await stepText(name)), name).toMatch(/the step changes no production code/i);
    }
  });

  // QFAI:AC-0001-0200-02
  // QFAI:EX-0001-0200-02
  // QFAI:AC-0001-0224-09
  // QFAI:AC-0001-0224-10
  // QFAI:EX-0001-0224-14
  it("states each step's own obligation", async () => {
    const bisect = flat(await stepText("implement-bisect"));
    expect(bisect).toMatch(/report that the culprit is to be reverted when all three hold/i);
    expect(bisect).toMatch(/run `git bisect reset` on every exit path/i);
    expect(bisect).toMatch(/start the session with `git bisect start <bad> <good>`/i);
    expect(bisect).toMatch(/125 when the revision cannot be built or started/i);
    expect(bisect).toMatch(/report the result as inconclusive with the candidate set/i);

    const refactor = flat(await stepText("implement-refactor"));
    expect(refactor).toMatch(/adds no example and runs no RED/i);
    expect(refactor).toMatch(/what a test asserts does not change/i);
    expect(refactor).toMatch(/a behaviour change is `change` work/);

    const retire = flat(await stepText("implement-retire"));
    expect(retire).toMatch(/add no test asserting that the mechanism is gone/i);

    const sweep = flat(await stepText("implement-sweep"));
    expect(sweep).toMatch(/record it in the check's baseline with the reason/i);
    expect(sweep).toMatch(/where a choice is critical, .*put the list of findings/i);

    const quarantine = flat(await stepText("implement-quarantine"));
    expect(quarantine).toMatch(/a recorded number of consecutive passing runs/i);
    expect(quarantine).toMatch(
      /When all of at least five recorded runs fail, nothing is quarantined/i,
    );
    expect(quarantine).toMatch(
      /report the outcome `failing-consistently`: the test fails every run/i,
    );
    expect(quarantine).toMatch(
      /flaky only when the runs at that one revision hold at least one failure matching the report and at least one pass/i,
    );
    expect(quarantine).toMatch(
      /When every recorded run passes, the failure is not reproduced: nothing is quarantined, no marker is written/i,
    );
    expect(quarantine).toMatch(/record the test as `unreproduced`/i);
    expect(quarantine).not.toMatch(/with one passing run/i);

    const bump = flat(await stepText("implement-dep-bump"));
    expect(bump).toMatch(/such as the `engines` field/i);
    expect(bump).toMatch(/never edit a lockfile by hand/i);
    expect(bump).toMatch(/when the dependency is `qfai` itself/i);
    expect(bump).toMatch(/`init --force`, the retired files the release notes list/i);
    expect(bump).toMatch(/names a spec contract to change, leave the contract unchanged/i);
    expect(bump).toMatch(/to the operator as a critical decision: return `awaiting_input`/i);
    expect(bump).toMatch(
      /on approval, report the contract finding, naming the contract's path, the finding, the fix, who approved it and when/i,
    );
    expect(bump).toMatch(
      /applying it is `change` work, whose `spec` stage edits the contract as approved/i,
    );
    expect(bump).toMatch(
      /when every other part of the update is met and recorded and the only finding left is the contract one, which it reports as `contract-finding`/i,
    );

    const toolingStep = await stepText("implement-tooling");
    const tooling = flat(toolingStep);
    expect(tooling).toMatch(/where the project ships CI to others, record one disposition/i);
    expect(tooling).toMatch(/record it as unverified until the next release/i);
    const externalParagraphs = sectionOf(toolingStep, "### External actions")
      .split(/\r?\n\s*\r?\n/u)
      .map(flat);
    const authority =
      externalParagraphs.find((paragraph) => /specific target.*action/i.test(paragraph)) ?? "";
    expect(authority).toMatch(/login.*permission grants.*authority expansion.*person-only/i);
    expect(authority).toMatch(/human-run.*triage handoff.*never executes.*user/i);
    expect(authority).toMatch(
      /settings.*credential installation.*require prior authority.*specific target.*action.*host.*actual.*allowed safe channel/i,
    );
    expect(authority).toMatch(/connector availability alone.*not proof/i);
    expect(authority).toMatch(/credential.*account.*project.*scope.*expiry.*ownership/i);
    expect(authority).toMatch(/one-time permission.*no continuing access/i);
    expect(authority).toMatch(/third-party credentials.*separate authority/i);
    expect(authority).toMatch(/no secrets.*chat.*logs.*tracked files/i);

    const result = externalParagraphs.find((paragraph) => /host denial/i.test(paragraph)) ?? "";
    expect(result).toMatch(
      /absent or unknown authority.*safe handling.*host denial.*stops.*dependent action/i,
    );
    expect(result).toMatch(
      /manual steps.*evidence.*read-only check.*confirm.*never bypass.*denial/i,
    );
    expect(result).toMatch(/repository changes.*external effects separately/i);
    expect(result).toMatch(
      /host access.*CI start.*authorization.*credential installation.*CI.*merge.*publication/i,
    );
    expect(result).toMatch(/each.*effect.*confirmed.*pending.*unverified.*not requested/i);
    expect(result).toMatch(
      /target.*exact.*(?:revision|head).*evidence URL.*blocker.*resume condition/i,
    );
    expect(result).toMatch(/green CI.*not proof.*merge.*publication/i);
    expect(flat(sectionOf(toolingStep, "## What it writes"))).toMatch(
      /each command run.*result.*stage report/i,
    );
    expect(flat(sectionOf(toolingStep, "## Gate"))).toMatch(
      /every part that can run here ran and passed.*cannot run.*check.*waits/i,
    );

    const backport = flat(await stepText("implement-backport"));
    expect(backport).toMatch(
      /`git cherry-pick -n -x`.*`verify-commit` makes the commit and names each picked commit/,
    );
    expect(backport).toMatch(/do not push, merge, tag or publish/i);

    const benchmark = flat(await stepText("implement-benchmark"));
    expect(benchmark).toMatch(/a difference inside the measured spread is no difference/i);
  });

  // QFAI:AC-0001-0220-04
  // QFAI:EX-0001-0220-55
  it("lets implement-retire retire a feature whose specification an earlier stage already rewrote, adding no test", async () => {
    const retiring = flat(sectionOf(await stepText("implement-retire"), "## Retiring a feature"));
    expect(retiring).toMatch(/where the user asked to remove a feature/i);
    expect(retiring).toMatch(
      /the specification stage before this step already removed or rewrote/i,
    );
    expect(retiring).toMatch(
      /when a contract rule still cites an example that stage removed, the step changes nothing: it returns `needs_repair`/i,
    );
    expect(retiring).toMatch(
      /a test is deleted only when every example its example annotations name was removed in the specification stage's diff/i,
    );
    expect(retiring).toMatch(/lists each deleted test with the example IDs it was deleted for/i);
    expect(retiring).toMatch(
      /a test that annotates any example the specification keeps stays\. The step changes its assertions to what the rewritten specification states/i,
    );
    expect(retiring).toMatch(/moves its example annotation to the rewritten example/i);
    expect(retiring).toMatch(
      /a test that refers to the feature but annotates no removed example is not deleted\. The stage report lists it/i,
    );
    expect(retiring).toMatch(/no test is added, neither for the removal nor for the new wording/i);
  });

  // QFAI:AC-0001-0220-04
  // QFAI:EX-0001-0220-61
  it("lets implement-refactor rename a concept the specification stage already renamed, adding no test", async () => {
    const step = await stepText("implement-refactor");
    const renaming = flat(sectionOf(step, "## Renaming a concept"));
    expect(renaming).toMatch(/the user asked to rename a concept across the project/i);
    expect(renaming).toMatch(
      /the specification stage before this step already renamed it in the glossary, business-flow documents, stories, examples and contract rules, keeping every ID/i,
    );
    expect(renaming).toMatch(
      /code identifiers, file names, user-visible text, configuration and documents/i,
    );
    expect(renaming).toMatch(/a test changes only where it names the concept/i);
    expect(renaming).toMatch(/no test is added or deleted, and no example annotation changes/i);
    expect(renaming).toMatch(/a name the specification did not rename keeps its old name/i);
    expect(flat(sectionOf(step, "## Gate"))).toMatch(
      /no assertion changed except to carry a renamed concept's new name\./i,
    );
  });

  // QFAI:AC-0001-0220-04
  // QFAI:EX-0001-0220-62
  it("has implement-retire read a kept test's body before it moves the test's annotation", async () => {
    const retiring = flat(sectionOf(await stepText("implement-retire"), "## Retiring a feature"));
    expect(retiring).toMatch(
      /before it moves an annotation, it reads the test's body and confirms that it asserts the rewritten example's observable outcome/i,
    );
  });

  // QFAI:AC-0001-0225-02
  // QFAI:EX-0001-0225-23
  it("has the code review read the body of a test whose annotation the change adds, moves or copies", async () => {
    const reviewer = flat(await readShipped("agent/implementation-reviewer.md"));
    expect(reviewer).toMatch(
      /when the change adds, moves or copies an AC or EX annotation, read the annotated test's body and confirm that it asserts the example's observable outcome, or for an AC annotation that it asserts the criterion/i,
    );
    expect(reviewer).toMatch(
      /an annotation on a test that checks something else is a finding and traces to `defect:correctness`/i,
    );
  });
});

describe("implement-diagnose", () => {
  // QFAI:AC-0001-0215-01
  // QFAI:EX-0001-0215-01
  it("gives exactly one verdict from the eleven", async () => {
    const text = await stepText("implement-diagnose");
    for (const verdict of VERDICTS) {
      expect(rowOf(sectionOf(text, "## Procedure"), `| \`${verdict}\``), verdict).not.toBe("");
    }
    const listed = VERDICTS.map((verdict) => `\`${verdict}\``).join(", ");
    expect(flat(text)).toContain(
      `exactly one verdict in \`diagnosis.verdict\`, one of: ${listed};`,
    );
  });

  // QFAI:AC-0001-0215-01
  // QFAI:EX-0001-0215-02
  it("changes no tracked file in read-only mode", async () => {
    const text = await stepText("implement-diagnose");
    const readOnly = flat(sectionOf(text, "## Read-only mode"));
    expect(readOnly).toMatch(/reproduces only by reading and by commands that change nothing/i);
    expect(readOnly).toMatch(/not the operation the request asks a person to run/i);
    expect(flat(sectionOf(text, "## What it writes"))).toMatch(
      /elsewhere, and in read-only mode, the step changes no file git tracks/i,
    );
    expect(flat(sectionOf(text, "## What it writes"))).toContain(
      "Its reproduction record goes in the stage report, not in a file.",
    );
  });

  // QFAI:AC-0001-0186-04
  // QFAI:AC-0001-0187-01
  // QFAI:EX-0001-0186-08
  // QFAI:EX-0001-0187-01
  // QFAI:EX-0001-0187-06
  // QFAI:EX-0001-0215-03
  it("reports the verdict and leaves the type of work it shows to the session, keeping no new test for another type", async () => {
    const text = await stepText("implement-diagnose");
    expect(flat(sectionOf(text, "## Procedure"))).toContain(
      "The verdict is what the run acts on. Some verdicts show the request is another type of work, or that there is nothing to change; the step reports the verdict and the session picks the type.",
    );
    expect(flat(sectionOf(text, "## The failing test"))).toContain(
      "A verdict that shows another type of work leaves no new test behind: remove the test written here.",
    );
    expect(flat(sectionOf(await readShipped("rule/workflow.md"), "## Work types"))).toContain(
      "A step reports its result. When the result shows the request is another type of work, the session picks the type again, takes that type's plan and says so in its report. When it shows there is nothing to change, the run ends with the report.",
    );
  });
});

describe("implement-tdd", () => {
  it("aligns the surfaces that do not own the truth and regenerates what is generated", async () => {
    const text = await stepText("implement-tdd");
    const align = flat(sectionOf(text, "## Align the other surfaces"));
    expect(align).toMatch(/assistant text the project ships to others/i);
    expect(align).toMatch(/move each test that pins the old wording or value to the new one/i);
    expect(align).toMatch(/run the project's generation or synchronisation command/i);
    expect(align).toMatch(/change nothing on the surface that owns the truth/i);
  });

  it("assembles a UI-affecting flow's screens into the product before the flow is done", async () => {
    const text = await stepText("implement-tdd");
    const assemble = flat(sectionOf(text, "## Assemble the flow's screens"));
    expect(assemble).toMatch(/shell its UI contract's `navigation\.shell` names/i);
    expect(assemble).toMatch(/through the app's own links, not only by its URL/i);
    expect(assemble).toMatch(/each part the flow's screens repeat one shared component/i);
    // A rerun whose examples are already annotated does not skip the assembly.
    expect(flat(sectionOf(text, "## Passes when"))).toMatch(
      /for a UI-affecting flow, its screens are already assembled and captured/i,
    );
    expect(assemble).toMatch(/capture each changed route/i);
    expect(assemble).toMatch(/raised as drift/i);
    expect(flat(sectionOf(text, "## Gate"))).toMatch(
      /for a UI-affecting flow, its screens are assembled and captured/i,
    );
  });
});

async function procedureText(): Promise<string> {
  expect(shippedExists("step/implement-procedure/STEP.md")).toBe(true);
  return readShipped("step/implement-procedure/STEP.md");
}

describe("the procedure writer", () => {
  // QFAI:AC-0001-0224-13
  // QFAI:EX-0001-0224-49
  it("belongs to qfai-implement while named business-flow implementation skips it", async () => {
    expect(await skillSteps("qfai-implement")).toContain("implement-procedure");
    const text = await procedureText();
    const front = frontMatterOf(text);
    expect([front.name, front.owner]).toEqual(["implement-procedure", "qfai-implement"]);
    const skill = await readShipped("skill/qfai-implement/SKILL.md");
    const routeOnly = flat(sectionOf(skill, "## Procedure authoring"));
    expect(routeOnly).toMatch(/(?:only|when).*plan.*names.*implement-procedure/iu);
    expect(routeOnly).toMatch(
      /invocation.*business[ -]flow.*skip|business[ -]flow.*invocation.*skip/iu,
    );
    expect(routeOnly).toMatch(/existing.*flow.*steps|flow.*steps.*above/iu);
    expect(routeOnly).toContain(".qfai/assistant/step/implement-procedure/STEP.md");
  });

  // QFAI:AC-0001-0224-13
  // QFAI:EX-0001-0224-47
  it("authors only the authorized procedure scope without fabricating implementation deliverables", async () => {
    const text = await procedureText();
    const reads = flat(sectionOf(text, "## Reads"));
    expect(reads).toMatch(/work order/iu);
    expect(reads).toMatch(/(?:authorized|write).*scope/iu);
    const procedure = flat(sectionOf(text, "## Procedure"));
    for (const term of [
      "inputs",
      "actions",
      "commands",
      "required values",
      "order",
      "failure",
      "recovery",
    ]) {
      expect(procedure).toContain(term);
    }
    expect(procedure).toMatch(/existing.*policy/iu);
    expect(procedure).toMatch(/(?:only|nothing outside).*authorized.*(?:documents|scope)/iu);
    const scope = flat(sectionOf(text, "## What this is for"));
    expect(scope).toMatch(/(?:do not|never|no).*?(?:fabricat|invent).*business[ -]flow/iu);
    expect(scope).toMatch(/code.*tests.*(?:specification|spec).*contract/iu);
    const checks = flat(sectionOf(text, "## Gate"));
    expect(checks).toMatch(/lint.*link/iu);
    expect(checks).toContain("common-gate-run");
  });

  // QFAI:AC-0001-0224-13
  // QFAI:EX-0001-0224-48
  // QFAI:EX-0001-0224-45
  it("stops upstream edits before writing and preserves maintenance's semantic refusal", async () => {
    const text = await procedureText();
    const boundary = flat(sectionOf(text, "## Before writing"));
    for (const term of ["policy", "story", "contract", "assistant"])
      expect(boundary).toContain(term);
    expect(boundary).toMatch(/stop.*before.*(?:edit|writ)/iu);
    expect(boundary).toMatch(/(?:owning|owner).*stage/iu);
    expect(boundary).toMatch(
      /Markdown.*(?:does not|never).*owner|(?:does not|never).*owner.*Markdown/iu,
    );
    const maintenance = flat(
      sectionOf(await readShipped("step/maintain-edit/STEP.md"), "## The edit"),
    );
    expect(maintenance).toMatch(/semantic effect.*stop before.*editing/iu);
    expect(maintenance).toMatch(/do not make the edit/iu);
  });

  // QFAI:AC-0001-0224-13
  // QFAI:EX-0001-0224-52
  it("separates authored instructions from execution and reports missing facts or checks honestly", async () => {
    const text = await procedureText();
    const boundary = flat(sectionOf(text, "## Before writing"));
    expect(boundary).toMatch(/(?:missing.*(?:required|facts)|(?:required|facts).*missing).*stop/iu);
    expect(boundary).toMatch(/(?:invent|guess).*values|values.*(?:invent|guess)/iu);
    const actions = flat(sectionOf(text, "## Action authority"));
    expect(actions).toMatch(/(?:authoring|writing).*does not.*(?:authorize|authority)/iu);
    for (const term of ["publication", "deletion", "login", "permission"])
      expect(actions).toContain(term);
    expect(actions).toMatch(
      /(?:perform|execute).*no|no.*(?:perform|execute)|do not.*(?:perform|execute)/iu,
    );
    const report = flat(sectionOf(text, "## Stage report"));
    expect(report).toMatch(/changed.*paths/iu);
    expect(report).toMatch(
      /(?:not executed|unobserved).*procedure|procedure.*(?:not executed|unobserved)/iu,
    );
    expect(report).toContain("UNRUN");
    expect(report).toMatch(/(?:unavailable|missing).*checks|checks.*(?:unavailable|missing)/iu);
  });

  // QFAI:AC-0001-0224-13
  // QFAI:EX-0001-0224-54
  it("edits a script the procedure names only as far as the change needs, keeping its checks", async () => {
    const text = await procedureText();
    expect(flat(sectionOf(text, "## What this is for"))).toContain(
      "The one exception is a script the document itself names for the operator to run",
    );
    const scripts = flat(sectionOf(text, "## Named scripts"));
    expect(scripts).toContain(
      "Edit a script only when the document names it for the operator to run and the procedure change requires the edit, and only as far as the change requires.",
    );
    expect(scripts).toContain(
      "Keep that script's existing tests and checks passing, and add coverage for the change where the repository has tests for the script.",
    );
    expect(scripts).toContain(
      "Any other code, a new script, or a script change the procedure does not need belongs to another stage: stop before writing and name it.",
    );
    expect(flat(sectionOf(text, "## Procedure"))).toContain(
      "When a named script changed, also run its existing tests and checks through `common-gate-run`",
    );
    expect(flat(sectionOf(text, "## Gate"))).toContain(
      "A changed named script passes its existing tests and checks",
    );
    expect(flat(sectionOf(text, "## Stage report"))).toContain(
      "and the coverage added, or that the repository has no tests for it,",
    );
  });

  it("records no applicable checker when no defined check covers the changed files", async () => {
    const text = await procedureText();
    const procedure = flat(sectionOf(text, "## Procedure"));
    expect(procedure).toContain(
      "A check applies when a Standard commands entry (normally `Lint` or `Format`) runs a checker over the changed files' type; where you cannot tell, run the entry and record its result.",
    );
    expect(procedure).toContain(
      'record "no applicable checker" in the stage report: it is neither a pass nor UNRUN, and it is not required.',
    );
    expect(procedure).toContain(
      'A defined check that reports it checked none of the changed files is recorded with its output as run; it is not a pass for those files, and it is not "no applicable checker".',
    );
    expect(procedure).toContain(
      "This does not narrow the gate set under `common-gate-run` step 1; it covers only a check that does not exist.",
    );
    const gate = flat(sectionOf(text, "## Gate"));
    expect(gate).toContain(
      'Where no checker covers the changed files, the stage report records "no applicable checker", which neither passes nor blocks the gate.',
    );
  });
});
