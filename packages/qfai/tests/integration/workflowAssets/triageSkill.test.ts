/**
 * Integration: the `qfai-triage` stage skill `qfai init` ships and its eleven steps — what the parent
 * lists, what each step's front matter and routing entry carry, and what the shipped text says a
 * request that ends without a change leaves behind.
 */
import { describe, expect, it } from "vitest";
import { loadBuiltInPlans } from "../../../src/core/workflow/plans.js";
import { parseAutopilotPolicy } from "../../../src/core/validators/autopilotPolicy.js";
import {
  flat,
  frontMatterOf,
  readShipped,
  rowOf,
  sectionOf,
  skillSteps,
} from "../../helpers/shippedAssistant.js";

const SKILL = "skill/qfai-triage/SKILL.md";

const TRIAGE_STEPS = [
  "triage-close",
  "triage-answer",
  "triage-investigate",
  "triage-request-info",
  "triage-dedupe",
  "triage-decompose",
  "triage-cluster",
  "triage-security-intake",
  "triage-handoff",
  "triage-owned-cleanup",
  "triage-operate",
];

function step(name: string): Promise<string> {
  return readShipped(`step/${name}/STEP.md`);
}

describe("qfai-triage as a stage skill", () => {
  // QFAI:AC-0001-0214-04
  // QFAI:EX-0001-0214-05
  // QFAI:AC-0001-0211-02
  // QFAI:AC-0001-0220-06
  // QFAI:EX-0001-0211-45
  // QFAI:EX-0001-0211-46
  // QFAI:EX-0001-0220-49
  it("lists the eleven triage steps, private security intake first and closing last, and opens its description with its trigger", async () => {
    const steps = await skillSteps("qfai-triage");
    expect([...steps].sort()).toEqual([...TRIAGE_STEPS].sort());
    expect(steps[0]).toBe("triage-security-intake");
    expect(steps.at(-1)).toBe("triage-close");
    const table = sectionOf(await readShipped(SKILL), "## Steps");
    const rowsInOrder = steps.map((name) => table.indexOf(`| \`${name}\``));
    expect(rowsInOrder.every((at) => at >= 0)).toBe(true);
    expect([...rowsInOrder].sort((a, b) => a - b)).toEqual(rowsInOrder);
    expect(flat(table)).toMatch(
      /`triage-security-intake` runs first, so a vulnerability report is taken in privately before any other step can write about it in a public place/,
    );

    const front = frontMatterOf(await readShipped(SKILL));
    const description = String(front.description);
    expect(description).toMatch(/^Use when invoked by name or handed a QFAI work order\b/);
    expect(Array.from(`${String(front.name)}${description}`).length).toBeLessThanOrEqual(400);
    expect(description).toContain("authorized current-task temp dir cleanup");
    expect(description).not.toMatch(/[<>]/);
    expect(Object.keys(front)).not.toContain("disable-model-invocation");
    expect(Object.keys(front)).not.toContain("routing-profile");

    for (const name of steps) {
      const stepFront = frontMatterOf(await step(name));
      expect(stepFront.name, name).toBe(name);
      expect(stepFront.owner, name).toBe("qfai-triage");
    }
    const cleanup = await step("triage-owned-cleanup");
    const reads = flat(sectionOf(cleanup, "## Reads"));
    expect(reads).toMatch(/user.*(?:current request|standing instruction).*exact cleanup targets/i);
    expect(reads).toMatch(/current task.*created.*owns/i);
    const phases = sectionOf(cleanup, "## Procedure").split(/(?=^\d+\.)/m);
    const authority = flat(phases.find((phase) => /^1\./.test(phase)) ?? "");
    expect(authority).toMatch(/exact targets.*authority.*deleting/i);
    expect(authority).toMatch(/empty artifacts.*ignored paths.*available tool.*not authority/i);
    expect(authority).toMatch(/no tracked deliverable.*need files/i);
    expect(authority).toMatch(/host-managed.*external paths.*outside/i);

    const preflight = flat(phases.find((phase) => /^2\./.test(phase)) ?? "");
    expect(preflight).toMatch(/entire preflight.*every target.*before deleting any/i);
    expect(preflight).toMatch(
      /specific directory beneath.*never.*root itself.*workspace root.*Git metadata/i,
    );
    expect(preflight).toMatch(/Git ignores.*contents.*no tracked file.*inside/i);
    expect(preflight).toMatch(/do not change ignore rules/i);
    expect(preflight).toMatch(/allow only ordinary directories and regular files/i);
    expect(preflight).toMatch(
      /required host deletion permissions.*every target.*before the first deletion/i,
    );
    expect(preflight).toMatch(/read-only permission inspection.*not proof of deletion permission/i);
    expect(preflight).toMatch(
      /missing or unknown permission.*entire cleanup.*without deleting any target/i,
    );
    expect(preflight).toMatch(
      /every descendant.*every path component.*reject.*symbolic links.*junctions.*reparse points.*nested repositories.*special entries/i,
    );
    expect(preflight).toMatch(
      /current-task ownership.*every entry.*no process.*other task.*pending operation.*uses/i,
    );
    expect(preflight).toMatch(/unknown ownership or use stops.*do not terminate processes/i);
    expect(preflight).toMatch(
      /identity.*contents.*detect replacement.*additions.*changes.*before each deletion/i,
    );
    expect(preflight).toMatch(/snapshot tracked contents.*index separately/i);

    const recheck = flat(phases.find((phase) => /^3\./.test(phase)) ?? "");
    expect(recheck).toMatch(/recheck each target.*immediately before deleting/i);
    expect(recheck).toMatch(/stop.*path.*identity.*contents or permissions changed.*unknown/i);
    expect(recheck).toMatch(/literal absolute paths.*one shell/i);
    expect(recheck).toMatch(
      /never.*another shell.*follow links.*disable.*guard.*elevate.*bypass.*host denial/i,
    );

    const deletion = flat(phases.find((phase) => /^4\./.test(phase)) ?? "");
    expect(deletion).toMatch(/delete only.*approved targets/i);
    expect(deletion).toMatch(/denial before deletion.*every target untouched/i);
    expect(deletion).toMatch(
      /failure after deletion began.*stops further work.*removed.*remains.*could not be confirmed/i,
    );
    expect(deletion).toMatch(/do not claim rollback.*completed cleanup.*partial failure/i);

    const verification = flat(phases.find((phase) => /^5\./.test(phase)) ?? "");
    expect(verification).toMatch(/exact targets.*absent.*tracked contents.*index.*starting state/i);
    expect(verification).toMatch(/check fails or cannot run.*unfinished.*remaining targets/i);
    expect(verification).toMatch(/do not record.*cleaned.*start.*closing step.*succeeded/i);
    const writes = flat(sectionOf(cleanup, "## What it writes"));
    expect(writes).toMatch(
      /no tracked file or index entry.*only.*authorized ignored temporary directories/i,
    );
    expect(writes).toMatch(
      /receipt.*stage report.*authority.*ownership evidence.*exact targets.*preflight.*deletion results.*absence checks.*tracked-content.*index comparison/i,
    );
    expect(writes).toMatch(/ignored receipt file stays outside.*deletion targets.*stage report/i);
    expect(flat(sectionOf(cleanup, "## Gate"))).toMatch(
      /every exact target.*absent.*tracked contents.*index.*unchanged.*receipt.*evidence/i,
    );
    expect(flat(sectionOf(cleanup, "## Gate"))).toMatch(
      /missing authority.*uncertain ownership.*unsafe paths.*host denial.*partial failure.*unfinished.*only.*completed gate.*cleaned/i,
    );

    const extractionReference = await readShipped("skill/qfai-run/references/extraction.md");
    const eligibility = flat(
      extractionReference
        .split(/\r?\n\s*\r?\n/u)
        .find((paragraph) => /^For `owned-temporary-cleanup`/.test(paragraph)) ?? "",
    );
    expect(eligibility).toMatch(
      /user.*current request.*standing instruction.*ownership evidence.*exact.*temporary scope.*before setting/i,
    );
    expect(eligibility).toMatch(
      /empty artifacts.*ignored files.*available tools.*prove no authority/i,
    );
    expect(eligibility).toMatch(
      /host-managed.*external paths.*other tasks.*tracked files.*outside/i,
    );
    expect(eligibility).toMatch(/unknown scope.*ownership.*authority.*use.*does not qualify/i);
    expect(flat(sectionOf(cleanup, "## Procedure"))).toMatch(
      /step runs no SDD.*repository-wide gate.*commit.*push/i,
    );
    const close = flat(sectionOf(await step("triage-close"), "## Procedure"));
    expect(close).toMatch(
      /use.*cleaned.*only after.*triage-owned-cleanup.*gate.*absence.*unchanged-content.*index evidence/i,
    );
    expect(close).toMatch(
      /denial.*partial failure.*missing check.*unfinished.*not closed.*cleaned/i,
    );
  });
});

describe("qfai-triage invoked by name", () => {
  // QFAI:AC-0001-0214-04
  // QFAI:EX-0001-0214-06
  it("runs the duplicate check and the close for a duplicate question, and ends at its stage", async () => {
    const skill = await readShipped(SKILL);
    const steps = sectionOf(skill, "## Steps");
    expect(rowOf(steps, "| `triage-dedupe`")).toMatch(/may repeat an existing item/);
    expect(rowOf(steps, "| `triage-close`")).toMatch(/Only `triage-security-intake` ran/);
    expect(flat(steps)).toMatch(/Invoked by name, the skill ends at this stage/);
    expect(flat(steps)).toMatch(/starts no other stage and routes no follow-up/);
    const reviewerGate = flat(sectionOf(skill, "### Reviewer Gate"));
    expect(reviewerGate).toMatch(/A tracked file the stage changed fails the review/);
    expect(reviewerGate).toMatch(
      /except these: - the run's deliberation record and the `open-questions\.md` rows the run wrote, which `triage-close` commits locally and does not push; - the approval row, if any, that `qfai-run` records in `decisions\.md` before `triage-handoff` runs/,
    );
    expect(reviewerGate).toMatch(
      /`triage-owned-cleanup` keeps its own check that tracked contents and the index are unchanged/,
    );
    const completion = flat(sectionOf(skill, "## Completion"));
    expect(completion).toMatch(/never says a (?:tracked )?change is done/i);
    expect(completion).toMatch(/the stage commits only the records the Reviewer Gate allows/);
    const description = String(frontMatterOf(skill).description);
    expect(description).toContain(
      "Ordinary triage writes only its deliberation record, open questions and approval row.",
    );
    expect(description).toContain("Authorized operations follow the Reviewer Gate.");
    expect(flat(sectionOf(skill, "## Inputs"))).toMatch(
      /still writes the run's deliberation record when it asks the user a question or takes an agent decision, except in a private security intake: a run where `triage-security-intake` takes a vulnerability report in privately writes no deliberation record that could disclose it\. Its questions, decisions and severity stay in the ignored intake record that step names/,
    );
    expect(reviewerGate).toMatch(
      /A private security intake allows none of these: when `triage-security-intake` ran, any tracked file the stage changed fails the review, its deliberation record included/,
    );
    expect(completion).toMatch(
      /After a private security intake, the stage made no commit, and its report stays private, as `triage-security-intake` says/,
    );
    expect(flat(sectionOf(skill, "## Default Autopilot Policy"))).toMatch(
      /A security report stays private until the fix is ready to disclose; its intake writes no deliberation record and changes no tracked file/,
    );
    const intake = await step("triage-security-intake");
    expect(flat(sectionOf(intake, "## Procedure"))).toMatch(
      /never a row of the deliberation record, which git tracks/,
    );
    expect(flat(sectionOf(intake, "## What it writes"))).toMatch(
      /No file git tracks\. Keep the intake record in an ignored file/,
    );
    expect(flat(sectionOf(skill, "## Default Autopilot Policy"))).toMatch(
      /Triage follows the Reviewer Gate's tracked-write limits/,
    );

    const policy = parseAutopilotPolicy(skill, "qfai-triage");
    expect(policy.hardRequiredMissing).toEqual([]);
    expect(policy.hardRequiredUnknown).toEqual([]);
    expect(
      parseAutopilotPolicy("## Default Autopilot Policy\n", "qfai-triage").hardRequiredMissing,
    ).toEqual(["triage request"]);

    for (const name of TRIAGE_STEPS) {
      expect(flat(sectionOf(await step(name), "## What it writes")), name).toMatch(
        /No file git tracks|No tracked file or index entry/,
      );
    }
    expect(flat(await step("triage-dedupe"))).toMatch(/does not edit the items it links/);
    const remit = sectionOf(
      await readShipped("rule/references/reviewer-remit.md"),
      "## Reviewer remit",
    );
    // The remit names the Reviewer Gate's exceptions, so a reviewer does not flag them.
    const triageRow = rowOf(remit, "`/qfai-triage`");
    expect(triageRow).toMatch(/no tracked file changed except/);
    expect(triageRow).toMatch(/deliberation record/);
    expect(triageRow).toMatch(/`open-questions\.md` rows/);
    expect(triageRow).toMatch(/`triage-close` commits locally/);
    expect(triageRow).toMatch(
      /approval row `qfai-run` records in `decisions\.md` before `triage-handoff`/,
    );
    expect(triageRow).toMatch(/none of these after a private security intake/);
  });
});

describe("a question answered without a change", () => {
  // QFAI:AC-0001-0214-01
  // QFAI:EX-0001-0214-01
  // QFAI:EX-0001-0214-11
  // QFAI:EX-0001-0223-08
  it("excludes only the pre-handoff approval record from the route's no-change gate", async () => {
    const gate = flat(sectionOf(await step("triage-close"), "## Gate"));

    expect(gate).toMatch(/\bno tracked file (?:was )?changed by (?:any|a|the) triage step\b/i);
    expect(gate).toMatch(/\bonly (?:exception|exclusion|tracked-file changes allowed)\b/i);
    expect(gate).toMatch(
      /\bthe approval row, if any, that `qfai-run` writes in `decisions\.md` under its step 7\b/i,
    );
    expect(gate).toContain("`decisions.md`");
    expect(gate).toMatch(/`qfai-run`.*\b(?:records|writes)\b.*\bbefore\b.*`triage-handoff`/i);
    expect(gate).toContain(
      "The local commit holds only the record and those rows, and nothing was pushed.",
    );

    for (const name of ["triage-handoff", "triage-close"]) {
      expect(flat(sectionOf(await step(name), "## What it writes")), name).toMatch(
        /No file git tracks/,
      );
    }
    expect(flat(sectionOf(await step("triage-close"), "## What it writes"))).toMatch(
      /when the release change is produced outside this run \(by a release workflow or bot\), the stage report records the release approval with what was approved, who approved it, when, and the chosen option's label, and lists the row as a pending follow-up; the next change that touches `decisions\.md` appends its row/i,
    );
    const handoff = await step("triage-handoff");
    expect(flat(sectionOf(handoff, "## Procedure"))).toMatch(
      /run none of the operation here: no push, publication, tag or change to an account/i,
    );
    expect(flat(sectionOf(handoff, "## Gate"))).toMatch(/nothing was run on their behalf/i);
  });

  // QFAI:AC-0001-0214-01
  // QFAI:EX-0001-0214-01
  it("answers in one triage stage with no verify stage and no review, and never says a change is done", async () => {
    const plan = (await loadBuiltInPlans()).find((each) => each.route === "answer-question");
    expect(
      plan?.stages.map((stage) => [stage.kind, stage.review, stage.steps.map((s) => s.name)]),
    ).toEqual([["triage", undefined, ["triage-investigate", "triage-answer", "triage-close"]]]);

    const close = await step("triage-close");
    expect(rowOf(close, "| `answered`")).toMatch(/The question was answered/);
    expect(flat(sectionOf(close, "## Gate"))).toMatch(/never says a (?:tracked )?change is done/);
    expect(flat(sectionOf(await step("triage-answer"), "## What it writes"))).toMatch(
      /No file git tracks/,
    );
  });

  // QFAI:AC-0001-0214-04
  // QFAI:EX-0001-0214-05
  // QFAI:AC-0001-0220-06
  // QFAI:EX-0001-0220-51
  // QFAI:AC-0001-0215-02
  // QFAI:EX-0001-0215-16
  it("runs the named operation, changes no tracked file, and stops at needs-change for a tracked change", async () => {
    const operate = await step("triage-operate");
    const procedure = flat(sectionOf(operate, "## Procedure"));
    expect(procedure).toMatch(/user's own instruction, or a project policy, names the\s*operation/);
    expect(procedure).toMatch(/needs a tracked file to change.*stops here\./);
    expect(procedure).toContain(
      "Use the test handoff below when it applies. For any other change, report `needs-change` with an extraction naming the artifacts that change, so the decision rules route it again.",
    );
    expect(procedure).toMatch(/Change nothing to make the operation pass/);
    expect(procedure).toMatch(
      /List each follow-up in the final report, since no close step follows/,
    );
    expect(flat(sectionOf(operate, "## What it writes"))).toMatch(/No file git tracks/);
    expect(flat(sectionOf(operate, "## Gate"))).toMatch(/no tracked file changed/);
    expect(flat(sectionOf(await readShipped(SKILL), "## Steps"))).toMatch(
      /`triage-operate` +\| Runs the operation the user named on finished work/,
    );
  });

  // QFAI:EX-0001-0220-65
  it("hands off a single branch with test-only conflicts without replanning", async () => {
    const paragraphs = sectionOf(await step("triage-operate"), "## Procedure")
      .split(/\r?\n[ \t]*\r?\n/)
      .map(flat);
    expect(paragraphs).toContain(
      "Apply this handoff to a single-branch operation and to each affected branch in a multi-branch operation. When every conflicting path on a branch belongs to the `tests` artifact, report `needs-change` and hand the conflict to the owner of the affected tests. Give the branch, its pre-merge commit, the fetched base commit and the conflicting paths. Emit no conflict-resolution extraction for that branch.",
    );
  });

  it("limits the skill's register cleanup exception to the named operation", async () => {
    const skill = await readShipped(SKILL);
    const gate = sectionOf(skill, "### Reviewer Gate");
    const exceptions = flat(
      gate
        .split(/\r?\n[ \t]*\r?\n/)
        .find((paragraph) => paragraph.startsWith("- the run's deliberation record")) ?? "",
    );
    expect(exceptions).toContain(
      "- changes `triage-operate` brings in through an authorized base merge;",
    );
    expect(exceptions).toMatch(
      /- in `run-operation`, the separate commit `triage-operate` makes when a union merge restores an open-question row that one side deleted\. Delete that row again and commit only that deletion before pushing/,
    );
    expect(exceptions).toContain("Keep all other register rows and IDs as merged.");
    expect(flat(sectionOf(skill, "## Completion"))).toMatch(
      /Apart from an authorized base merge.*in `run-operation`, the separate deletion of a restored question row/,
    );
    expect(flat(sectionOf(skill, "## Default Autopilot Policy"))).toMatch(
      /`triage-operate`.*authorized base merge\. Only in `run-operation` may it commit the separate deletion of a restored question row/,
    );
  });

  // QFAI:AC-0001-0220-06
  // QFAI:EX-0001-0220-52
  it("waits for the checks a merge needs and checks the merged result", async () => {
    const operate = await step("triage-operate");
    const procedure = flat(sectionOf(operate, "## Procedure"));
    expect(procedure).toMatch(/Wait for checks still running before a merge/);
    expect(procedure).toMatch(
      /Checks still running means every check run of the pull request's head commit that is queued or in progress, including checks branch protection does not require/,
    );
    expect(procedure).toMatch(
      /A merge waits until none is left, or stops and reports the checks still running; it never goes ahead because the host would allow it/,
    );
    expect(procedure).toMatch(/A failed check stops the merge too, until a rerun clears it/);
    expect(procedure).toMatch(
      /A report of a merge names the merge commit and, next to it, the state of the head commit's checks when it merged: each check run and its conclusion/,
    );
    expect(procedure).toMatch(/Poll no faster than the checks change/);
    expect(procedure).toMatch(
      /A failing check that a rerun does not clear stops the operation as a tracked change it needs/,
    );
    expect(procedure).toMatch(
      /After a merge, check the merged result: the target branch holds the merge commit, and, when the user asked to see them pass or the project's policy requires it, the checks the project runs on that branch pass/,
    );
    expect(procedure).toMatch(
      /A failure there is reported as `needs-change`, naming the merge commit, since the merge itself stands/,
    );
    expect(procedure).toMatch(/Never enable a host's auto-merge/);
    expect(procedure).toMatch(
      /Before a merge, read the pull request's base repository and base branch from the pull request's own metadata, never an assumed `origin\/main`/,
    );
    expect(procedure).toMatch(
      /Fetch that branch from the remote for that repository \(`git fetch <remote> <base>`\) and record the commit it fetched \(`git rev-parse FETCH_HEAD`\); a local remote-tracking ref alone may be stale/,
    );
    expect(procedure).toMatch(
      /Merge that recorded commit into the pull request's branch locally, push, and wait for the checks that push starts/,
    );
    expect(procedure).toMatch(
      /A conflict the host shows only in `decisions\.md`, its pages or `open-questions\.md` is resolved the same way: the union merge completes it/,
    );
    expect(procedure).toMatch(
      /Edit no register row except to delete again a question row the union merge kept although one side deleted it, committing that deletion before the push. Renumber no ID/,
    );
    expect(operate).toMatch(
      /^purpose:.*restored question-row deletion permitted only in run-operation/m,
    );
    expect(flat(sectionOf(operate, "## What it writes"))).toMatch(
      /No file git tracks changes except.+the restored question-row deletion described in step 4\. In `run-operation` only, delete an open-question row the union merge restored after one side deleted it\. Commit only that deletion in a separate commit before pushing/,
    );
    expect(flat(sectionOf(operate, "## Gate"))).toMatch(
      /separate `run-operation` commit that deletes only an open-question row the union merge restored after one side deleted it\. Other register rows and IDs remain as merged/,
    );
    expect(procedure).toContain("The union merge adds no review requirement of its own.");
    const waitForChecks = procedure.indexOf("wait for the checks that push starts");
    const review = procedure.indexOf(
      "Read the base repository's review requirements from the pull request's base branch and apply them to the updated head",
    );
    const finalFetch = procedure.indexOf("fetch the base again just before the final merge");
    const finalMerge = procedure.indexOf(
      "merge the pull request using the method the base repository requires",
    );
    expect(waitForChecks).toBeGreaterThan(0);
    expect(review).toBeGreaterThan(waitForChecks);
    expect(finalFetch).toBeGreaterThan(review);
    expect(finalMerge).toBeGreaterThan(finalFetch);
    const freshness = procedure.slice(finalFetch, finalMerge);
    expect(freshness).toContain(
      "If the fetched base commit differs from the recorded commit, record the new commit",
    );
    expect(freshness).toContain(
      "repeat the base refresh, checks and updated-head review for the new commit",
    );
    expect(freshness).toContain("Fetch the base again after each repeat.");
    expect(freshness).toContain(
      "When the fetched base matches the recorded commit and checks and review requirements hold for the updated head",
    );
    expect(procedure.slice(review, finalFetch)).toContain(
      "Record the head commit whose checks and review passed.",
    );
    const mergeRequest = procedure.slice(
      finalMerge,
      procedure.indexOf("Carry out any other named operation.", finalMerge),
    );
    expect(mergeRequest).toContain(
      "Make the forge merge conditional on that reviewed head commit.",
    );
    expect(mergeRequest).toContain(
      "If the head changes, repeat the base refresh, checks, review and final base fetch for the new head before attempting the conditional merge again.",
    );
    expect(mergeRequest).toContain(
      "If the forge cannot enforce the precondition, report `needs-change` and stop without merging.",
    );
    expect(procedure).not.toContain("only then merge");
    expect(procedure).not.toContain("ask for no new review of that merge");
    expect(procedure).toMatch(
      /A conflict in any other file stops the operation as a tracked change it needs/,
    );
  });

  // QFAI:AC-0001-0220-06
  // QFAI:EX-0001-0220-58
  it("searches for a matching open issue before creating one", async () => {
    const procedure = flat(sectionOf(await step("triage-operate"), "## Procedure"));
    expect(procedure).toMatch(
      /Before creating an issue, search the tracker for a matching open issue with the forge CLI's issue search and key terms from the title/,
    );
    expect(procedure).toMatch(
      /When one request files several issues, list the open issues once, with a limit, and match each title against that list/,
    );
    expect(procedure).toMatch(
      /A list that returned as many issues as its limit may be incomplete: page through the rest of the open issues, or search the tracker with key terms for each title that matched nothing, before creating it/,
    );
    expect(procedure).toMatch(
      /On a match, create no duplicate: comment on it only when the user's instruction allows comments and the finding adds what the match lacks; otherwise report the match and what the finding would add, and skip/,
    );
    expect(procedure).toMatch(
      /Where the search cannot run, such as with no tracker CLI, an authentication error or a rate limit, report that and leave creating the issue to the user, unless the instruction allows creating it without the search/,
    );
    expect(procedure).toMatch(/The report names the issue matched or created/);
  });

  // QFAI:AC-0001-0220-07
  // QFAI:EX-0001-0220-57
  it("carries out a release only on a quoted delegation, and never tags, publishes or approves it", async () => {
    const operate = await step("triage-operate");
    const release = flat(sectionOf(operate, "## A delegated release"));
    expect(release).toMatch(/runs this step after the user approves the release/);
    expect(release).toMatch(
      /Quote that instruction word for word, with where it came from: this request or an answer the user gave\. Never infer a delegation/,
    );
    expect(release).toMatch(
      /With no instruction to quote, or no version the user named, stop before any operation/,
    );
    expect(release).toMatch(/with the version the user named, never another/);
    expect(release).toMatch(/covers only the version edit stops once that edit is made/);
    expect(release).toMatch(
      /A release-notes or changelog edit the documents make by hand is a tracked change: report `needs-change`/,
    );
    expect(release).toMatch(/naming the `release` artifact and the `release-notes` signal/);
    expect(release).toMatch(
      /A version edit the documents make by hand, such as a version bump the preparation does not make, is a tracked change too: report `needs-change` with an extraction of it as an `order` naming the `release` artifact/,
    );
    expect(release).toMatch(
      /an `order` naming the `release` artifact and the `release-delegated` qualifier\. Its request carries the quoted instruction with its source, the approval row `qfai-run` wrote in `decisions\.md` before this step, the named version, and each file and field the documents name for the edit, as they name them, so the next plan's `implement-settled-edit` makes exactly that edit/,
    );
    expect(release).toMatch(
      /Before the report, collect every value the documents need for the edit: - A value the documents fix by a stated rule, such as "increment versionCode by 1", is computed by that rule and named with the rule quoted\. - A value the documents leave to judgement is asked of the user before the report, and the request names the answer/,
    );
    expect(release).toMatch(
      /After a `needs-change` report for a hand-made release edit, under an instruction that delegates more than the version edit, list as the user's follow-up: run the release again with the same quoted instruction once the edit lands\. An instruction that covers only the version edit is complete once the edit lands/,
    );
    expect(release).toMatch(
      /A version edit has landed when each field the documents name already holds the named version, and each value a rule computes already holds the value the rule gave for that version\. Then report no `needs-change` for it, compute no rule value again, and continue with the preparation/,
    );
    expect(release).toMatch(
      /Under a no-question mode, write it as an `open-questions\.md` row instead and stop before the report, as for a release point/,
    );
    expect(release).toMatch(
      /Any other hand-made release edit is reported the same way, its request naming each file, field and value the documents give for it/,
    );
    expect(release).not.toMatch(/has no route|as a blocker/);
    expect(release).toMatch(
      /Review the release pull request as the project's review rules say, and merge it only when they allow/,
    );
    expect(release).toMatch(
      /Create or push no tag by hand, publish nothing, and never approve the publication/,
    );
    expect(release).toMatch(/run the checks the release documents name for after it/);
    expect(release).toMatch(
      /Where the release documents make the merge the instruction for the tag, .*merge only when the quoted instruction names the merge or the whole release\. Otherwise stop once the release pull request is open, and hand the merge to the user/,
    );
    expect(release).toMatch(
      /carry the quoted instruction and the named version into that extraction's request/,
    );
    expect(release).toMatch(
      /Where the documents leave the tag to a person, or no release run starts after the merge, stop waiting and report the tag and the publication as the user's pending follow-ups/,
    );
    expect(release).toMatch(
      /While the run waits on the approval and the user has not said they will approve it in this session, stop waiting and report the approval as pending/,
    );
    expect(release).toMatch(/the preparation up to an open release pull request/);
    expect(flat(sectionOf(operate, "## Reads"))).toMatch(/version-discipline\.md/);
    expect(flat(sectionOf(operate, "## Gate"))).toMatch(
      /the delegation is quoted with its source, and that no tag, publication or publication approval came from the agent/,
    );
    expect(flat(sectionOf(await step("triage-handoff"), "## Procedure"))).toMatch(
      /delegates the release to the agent while this step waits.*Quote the instruction word for word with its source, do not report `handed-off`, and list the delegated release as the follow-up for the closing step, which closes the request as `deferred`/,
    );
    expect(flat(sectionOf(await step("triage-handoff"), "## Gate"))).toMatch(
      /one of two outcomes: the result is recorded as the person reported it, or, where the user delegated the release while this step waited, the delegation is quoted word for word with its source, no `handed-off` is reported, and the delegated release is listed as the follow-up the closing step closes as `deferred`/,
    );
  });

  // QFAI:AC-0001-0214-02
  // QFAI:EX-0001-0214-03
  it("records a documentation gap the answer shows as a follow-up, and plans nothing for it", async () => {
    expect(flat(sectionOf(await step("triage-answer"), "## Procedure"))).toMatch(
      /such as an option the documentation never mentions, record it as a follow-up for `triage-close`, or for the final report where no close step follows\. Do not fix it here/,
    );
    const close = await step("triage-close");
    const procedure = flat(sectionOf(close, "## Procedure"));
    expect(procedure).toMatch(/a gap in the documentation an answer exposed/);
    expect(procedure).toMatch(/Each follow-up states its goal and the reason it exists/);
    expect(procedure).toMatch(/no step is added to the run for it/);
    expect(flat(sectionOf(close, "## What it writes"))).toMatch(
      /stage report.*outcome.*each follow-up.*goal.*reason/i,
    );
  });
});

describe("a request routed again from the close", () => {
  // QFAI:AC-0001-0214-03
  // QFAI:EX-0001-0214-04
  // QFAI:AC-0001-0214-08
  // QFAI:EX-0001-0214-12
  // QFAI:EX-0001-0214-13
  // QFAI:EX-0001-0214-14
  it("applies the info-received and adopted re-routes before it picks a closure outcome", async () => {
    const close = await step("triage-close");
    const phases = sectionOf(close, "## Procedure").split(/(?=^\d+\.)/m);
    const first = flat(phases.find((phase) => /^1\./.test(phase)) ?? "");
    expect(first).toMatch(
      /^1\. Apply the re-routing cases first: .*report `info-received` or `adopted` .*pick nothing from the table\. Otherwise the request closes here: pick exactly one outcome from the table above\./,
    );
    const table = sectionOf(close, "## Outcomes");
    expect(table).not.toMatch(/`info-received`|`adopted`/);
    expect(rowOf(table, "`accepted`")).toMatch(
      /^\|\s*`accepted`\s*\|.*closes the request without implementation work in this project/,
    );
    expect(rowOf(table, "`deferred`")).toMatch(/^\|\s*`deferred`\s*\|.*with the reason/);
    const rerouting = flat(sectionOf(close, "## Re-routing"));
    expect(rerouting).toMatch(/report the outcome\s+`info-received`/);
    expect(rerouting).toContain(
      "- In `decide-design`, use `adopted` only when `discussion-interview` records explicit user approval to implement " +
        "the proposal in this project or an implementation decision under recorded delegation that covers it",
    );
    expect(rerouting).toContain(
      "If an implementation proposal is only an assumption or remains open, " +
        "record `deferred` with the reason and keep the proposal pending",
    );
    const plan = (await loadBuiltInPlans()).find((each) => each.route === "decide-design");
    const closeBranch = plan?.branchPoints?.find((point) => point.step === "triage-close");
    expect(closeBranch?.outcomes.map((outcome) => outcome.outcome)).toEqual(["adopted"]);
    expect(closeBranch?.outcomes[0]?.routes).toContain("add-feature");
  });
});

describe("a split request", () => {
  // QFAI:AC-0001-0214-06
  // QFAI:EX-0001-0214-08
  it("records each child as a follow-up with its dependencies and routes none of them", async () => {
    const decompose = flat(await step("triage-decompose"));
    expect(decompose).toMatch(
      /state its goal, the reason it exists, and the children it depends on/,
    );
    expect(decompose).toMatch(/Route none of them here/);

    const close = await step("triage-close");
    expect(rowOf(close, "| `split`")).toMatch(/split into child requests/);
    const procedure = flat(sectionOf(close, "## Procedure"));
    expect(procedure).toMatch(/A child that depends on another names that child in its reason/);
    expect(procedure).toMatch(/Route nothing/);
    expect(procedure).toMatch(/no step is added to the run for it/);
    expect(flat(sectionOf(close, "## What it writes"))).toMatch(
      /stage report.*outcome.*each follow-up.*goal.*reason/i,
    );
  });
});
