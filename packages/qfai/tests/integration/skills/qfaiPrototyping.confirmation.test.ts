/**
 * Prototyping completes on the user's confirmation.
 *
 * The loop is run by the `/qfai-prototyping` skill with the user, so the
 * shipped skill and its steps are the behaviour under test, together with the
 * one thing the CLI owes the loop: no `prototyping` command at all.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { EXIT_CODES } from "../../../src/cli/lib/exitCodes.js";
import { run } from "../../../src/cli/main.js";
import { loadConfig, readRejectedPrimaryUiContract } from "../../../src/core/config.js";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
  "..",
);
const TREES = ["packages/qfai/assets/init/.qfai/assistant", ".qfai/assistant"];

const read = (tree: string, relative: string): Promise<string> =>
  readFile(path.join(repoRoot, tree, relative), "utf-8");

/** Wrap-tolerant text: a rule is matched as one sentence, not by its wrap column. */
const flat = (text: string): string => text.replace(/\s*\n\s*/g, " ");

/** The body of one `## Heading` section, up to the next level-2 heading. */
function section(text: string, heading: string): string {
  const start = text.indexOf(`\n## ${heading}\n`);
  expect(start, `missing section ${heading}`).toBeGreaterThanOrEqual(0);
  const end = text.indexOf("\n## ", start + heading.length + 4);
  return text.slice(start, end < 0 ? undefined : end);
}

/** Runs the CLI with its output silenced and returns the exit code it set. */
async function exitCodeOf(argv: string[]): Promise<number | string | undefined> {
  const previous = process.exitCode;
  process.exitCode = undefined;
  const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    await run(argv, process.cwd());
    return process.exitCode;
  } finally {
    out.mockRestore();
    err.mockRestore();
    process.exitCode = previous;
  }
}

async function withConfig<T>(body: string, task: (root: string) => Promise<T>): Promise<T> {
  const root = await mkdtemp(path.join(os.tmpdir(), "qfai-prototyping-pin-"));
  try {
    await writeFile(path.join(root, "qfai.config.yaml"), body, "utf-8");
    return await task(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe.each(TREES)("%s", (tree) => {
  // QFAI:AC-0001-0228-01
  // QFAI:EX-0001-0228-01
  it("hands off on the user's confirmation, with no command or check certifying it", async () => {
    const skill = flat(await read(tree, "skill/qfai-prototyping/SKILL.md"));
    const loop = flat(await read(tree, "step/prototyping-loop/STEP.md"));
    const handoff = flat(await read(tree, "step/prototyping-handoff/STEP.md"));

    expect(skill).toContain("prototyping completes when the user confirms the prototype");
    expect(skill).toContain("no command or check certifies the result");
    expect(loop).toContain(
      "**Confirmed** — the user says the prototype is done — goes to `prototyping-handoff`.",
    );
    expect(handoff).toContain(
      "Copy the confirmed iteration to `.qfai/prototype/final/index.html`.",
    );
    expect(handoff).toContain("Write `.qfai/prototype/final/handoff.json`");
    expect(`${skill} ${loop} ${handoff}`).not.toMatch(/certificate|qfai prototyping/);
  });

  // QFAI:AC-0001-0228-01
  // QFAI:EX-0001-0228-05
  it("restyles the live app in place, reviews its routes and hands off without a copy", async () => {
    const loop = flat(await read(tree, "step/prototyping-loop/STEP.md"));
    const reviewer = flat(await read(tree, "skill/qfai-prototyping/references/reviewer-prompt.md"));
    const handoff = flat(await read(tree, "step/prototyping-handoff/STEP.md"));

    expect(loop).toContain(
      "The kind comes from the request, as preflight took it: `prototype`, the default, or `restyle` when the request changes only the styles and motion of screens the project already runs",
    );
    expect(loop).toContain(
      "writes `iter-NN/index.html` as a list of the live routes in scope, one link per declared screen",
    );
    expect(reviewer).toContain(
      "In a `restyle` iteration, the iteration page lists the live routes in scope: open each listed route in the running app and review it there.",
    );
    expect(handoff).toContain("In a `restyle` loop, copy nothing: the iteration is the live app.");
    expect(loop).toContain(
      "Each link carries the route's absolute URL and the setup it needs, such as a login or seed data.",
    );
    const preflight = flat(await read(tree, "step/prototyping-preflight/STEP.md"));
    expect(preflight).toContain(
      "For a `restyle` request, the live app must already be running. Also validate and check the live app's URL before the first iteration.",
    );
    const generator = section(
      await read(tree, "skill/qfai-prototyping/references/generator-prompt.md"),
      "Output layout",
    );
    const restyle = flat(generator.slice(generator.indexOf("### Restyle iterations")));
    expect(restyle).toContain(
      'The HTML envelope, the one self-contained file, the `<link rel="stylesheet">` ban and "nothing else" above do not apply:',
    );
    expect(restyle).toContain("Edit only the project's stylesheet and motion entry points");
    expect(restyle).toContain(
      "a restyle `pivot` rethinks only the visual treatment: screens, fields and behaviour stay.",
    );
    expect(preflight).toContain("For a `restyle` request, the live app must already be running.");
    expect(reviewer).toContain(
      "Read the edited stylesheet and motion files as well when filling `designMdViolations[]`.",
    );
    expect(restyle).toContain(
      "Write `iter-NN/index.html` as the list of live routes in scope: one link per declared screen, each with its absolute URL and the setup it needs",
    );
    expect(flat(section(await read(tree, "step/prototyping-handoff/STEP.md"), "Gate"))).toContain(
      "or, in a `restyle` loop, when `handoff.json` exists.",
    );
  });

  // QFAI:AC-0001-0228-03
  // QFAI:EX-0001-0228-06
  it("lets a restyle edit only the entry points its handoff names, carried by implement", async () => {
    const skill = flat(await read(tree, "skill/qfai-prototyping/SKILL.md"));
    const loop = flat(await read(tree, "step/prototyping-loop/STEP.md"));
    expect(skill).toContain(
      "A `restyle` loop writes those same files and, outside `.qfai/prototype/`, edits only the project's stylesheet and motion entry points: the repository paths its `final/handoff.json` lists under `entryPoints.stylesheet` and `entryPoints.motion`.",
    );
    expect(skill).toContain(
      "except the stylesheet and motion entry points a `restyle` loop edits; a `qfai` command reads only `final/handoff.json` and the plain text of the current `index.html` pages.",
    );
    expect(loop).toContain(
      "A restyle's edits are product code. The route's implement stage carries them: there they are change-noted, gated, tested and committed.",
    );
    expect(loop).toContain(
      "So a restyle needs a scope that includes the implement stage. A request extracted with the qualifier `restyle` is planned with only such scopes.",
    );
    expect(loop).toContain(
      "If the route's scope has no implement stage, stop and ask the user to re-plan before iteration 00.",
    );
  });

  // QFAI:AC-0001-0228-01
  // QFAI:EX-0001-0228-07
  it("builds and reviews only the run scope the record names, plus where a component renders", async () => {
    const grill = flat(await read(tree, "step/prototyping-grill/STEP.md"));
    const loop = flat(section(await read(tree, "step/prototyping-loop/STEP.md"), "Run scope"));
    const generator = flat(
      await read(tree, "skill/qfai-prototyping/references/generator-prompt.md"),
    );
    const reviewer = flat(await read(tree, "skill/qfai-prototyping/references/reviewer-prompt.md"));

    expect(grill).toContain(
      "The record's optional `## Run scope` section names what the run changes, one entry per line: a screen as `<ui-contract-id>/<screen>`, or a shared component by its repository path or by the `item` that `final/handoff.json` `procurement` names for it.",
    );
    expect(grill).toContain("a `## Run scope` an earlier run left does not carry over.");
    expect(grill).toContain("the record has no `## Run scope`, or an empty one;");
    expect(grill).toContain(
      "`final/handoff.json` is missing or lacks `finalArtifact` or `procurement`, as the restyle short form does;",
    );
    expect(grill).toContain(
      "Check the earlier `final/` against every declared screen outside the scope: it needs a route in `final/index.html` and a `procurement` row.",
    );
    expect(grill).toContain(
      "that at least one screen in `final/index.html` renders. Any other entry stops the run before the first iteration, naming it.",
    );
    expect(grill).toContain("no session narrows it");
    expect(grill).not.toContain("which UI contracts the confirmed prototype covers");
    expect(loop).toContain(
      "it holds three lists: the in-scope screens, the in-scope components, and the render-check screens, each the other screen that renders an in-scope component, named `<ui-contract-id>/<screen>` with that component.",
    );
    expect(loop).toContain(
      "The run's first iteration starts from a copy of `final/index.html`. Each later one builds on the previous iteration, whose out-of-scope parts are still `final/`'s.",
    );
    expect(loop).toContain("a `pivot` applies only inside the scope.");
    expect(loop).toContain(
      "Each run records `runScope` in `progress.md` afresh, beside `iterationKind`, before its first iteration, overwriting any earlier one.",
    );
    expect(loop).toContain("Otherwise `runScope` is recorded as absent.");
    expect(loop).toContain(
      "The run's first iteration is the first one after that record. It treats no earlier run's review or confirmation as its prior review or the user's last answer: those start with this run.",
    );
    expect(flat(await read(tree, "step/prototyping-loop/STEP.md"))).toContain(
      "`previousScore` and the prior reviews come from this run's own iterations; the run's first iteration has none.",
    );
    expect(generator).toContain(
      "A review or confirmation from an earlier run is not one of them: the run's first iteration is the first after `progress.md` records its `runScope`, present or absent.",
    );
    expect(reviewer).toContain(
      "from this run only: the run's first iteration, the first after `progress.md` records its `runScope`, has none.",
    );
    expect(reviewer).toContain(
      "cover the live review of all declared screens or, in a scoped run, of the pairs it reviews.",
    );
    expect(grill).toContain("Write no `## Run scope` in any of these cases.");
    expect(flat(await read(tree, "step/prototyping-loop/STEP.md"))).toContain(
      "In a scoped run it also reads `runScope` in `progress.md` and `.qfai/prototype/final/index.html`, every iteration.",
    );
    expect(generator).toContain(
      "6. In a scoped run, every iteration: `runScope` in `progress.md` and `.qfai/prototype/final/index.html`.",
    );
    expect(generator).toContain(
      "When `progress.md` records a `runScope`, the run's first iteration starts from a copy of `.qfai/prototype/final/index.html`, not from a seed, and each later iteration builds on the previous one",
    );
    expect(generator).toContain("A `pivot` rethinks only what is inside the scope.");
    expect(reviewer).toContain(
      "On each render-check screen, check only that the in-scope component renders there:",
    );
    expect(reviewer).toContain(
      "Return payloads for those pairs only, fold only them into the summary, and open no other screen.",
    );
    expect(reviewer).toContain(
      "When the scope names components only, the render-check screens are the whole review, and the summary's four scores rate the component as those screens render it.",
    );
    expect(flat(await read(tree, "skill/qfai-prototyping/references/iteration-loop.md"))).toContain(
      "A scoped run writes payloads only for the pairs it reviews: its in-scope and render-check screens.",
    );
  });

  // QFAI:AC-0001-0228-01
  // QFAI:EX-0001-0228-08
  it("merges a scoped result into final/ and records the confirmed scope", async () => {
    const handoffStep = flat(await read(tree, "step/prototyping-handoff/STEP.md"));
    const scoped = flat(
      section(await read(tree, "skill/qfai-prototyping/references/handoff.md"), "Scoped handoff"),
    );

    expect(handoffStep).toContain(
      "In a scoped run, replace only the in-scope parts and keep the rest, as the handoff reference's Scoped handoff says.",
    );
    expect(handoffStep).toContain("in a scoped run, the scope the user confirmed.");
    expect(scoped).toContain(
      "The unit of the merge is the screen route, one per declared screen, and each place a route renders an in-scope shared component.",
    );
    expect(scoped).toContain("Keep every other part as it was.");
    expect(scoped).toContain(
      "replace the `procurement` rows of the in-scope screens and components, keep every other row, so every declared screen still appears, and record the scope the user confirmed as `runScope`.",
    );
    expect(scoped).toContain(
      "Keep `finalArtifact`, `implementationNotes` and every other existing key, extending `implementationNotes` with what this run decided rather than rewriting it:",
    );
    expect(scoped).toContain('"runScope": {');
    expect(scoped).toContain("The confirmed prototype is then the whole of `final/`");
  });

  // QFAI:AC-0001-0228-02
  // QFAI:EX-0001-0228-02
  it("runs another iteration on a change and keeps the handoff waiting", async () => {
    const loop = flat(await read(tree, "step/prototyping-loop/STEP.md"));
    const handoff = flat(await read(tree, "step/prototyping-handoff/STEP.md"));

    expect(loop).toContain("until then it runs another iteration on the user's answer");
    expect(loop).toContain(
      "**A change** — the user asks for something this lineage can take — runs the next iteration",
    );
    expect(flat(section(await read(tree, "step/prototyping-loop/STEP.md"), "Gate"))).toContain(
      "The step passes when the user confirmed the prototype.",
    );
    expect(handoff).toContain("Runs only after the user confirmed the prototype");
  });

  // QFAI:AC-0001-0228-01
  // QFAI:EX-0001-0228-03
  it("completes with a blocking finding still open and names it in the report", async () => {
    const loop = flat(await read(tree, "step/prototyping-loop/STEP.md"));
    const gate = flat(section(await read(tree, "step/prototyping-handoff/STEP.md"), "Gate"));

    expect(loop).toContain(
      "A blocking finding the latest review still lists does not stop it; the final report names it.",
    );
    expect(gate).toContain(
      "every blocking finding, layout anti-pattern and `DESIGN.md` violation the latest review still lists",
    );
  });

  // QFAI:AC-0001-0228-03
  // QFAI:EX-0001-0228-04
  it("keeps every file the loop writes under .qfai/prototype", async () => {
    const skill = flat(await read(tree, "skill/qfai-prototyping/SKILL.md"));
    expect(skill).toContain(
      "In an ordinary prototyping run, every file the loop writes stays under `.qfai/prototype/`",
    );
    expect(skill).not.toContain("Every file the loop writes stays under");
    expect(skill).toContain(
      "Beside the loop, `prototyping-grill` writes what its UI research found to the UI research register, `.qfai/catalog/ui-research.yaml`, which later runs reuse.",
    );
    expect(skill).toContain(
      "No `qfai` command writes any of these files. A command reads the handoff record `.qfai/prototype/final/handoff.json`, which `npx qfai validate --profile saas-package` checks against the CLI-HANDOFF schema, and the plain text of the current `index.html` pages, which `npx qfai validate` checks.",
    );

    for (const step of ["prototyping-grill", "prototyping-loop", "prototyping-handoff"]) {
      const writes = section(await read(tree, `step/${step}/STEP.md`), "Writes");
      for (const target of writes.matchAll(/`(\.qfai\/[^`]+)`/g)) {
        // The grill's research and the corrections the user keeps at the handoff outlive the
        // run in the UI research register, the one `.qfai/` file kept outside the prototype folder.
        if (
          (step === "prototyping-grill" || step === "prototyping-handoff") &&
          target[1] === ".qfai/catalog/ui-research.yaml"
        )
          continue;
        expect(target[1], `${step} writes outside the prototype folder`).toMatch(
          /^\.qfai\/prototype\//,
        );
      }
    }
  });

  // QFAI:AC-0001-0138-01
  // QFAI:EX-0001-0138-01
  it("lets the request win over the configured pin and normalises neither", async () => {
    const skill = flat(await read(tree, "skill/qfai-prototyping/SKILL.md"));
    expect(skill).toContain("`qfai.config.yaml#prototyping.primaryUiContract`; the request wins.");
    expect(skill).toContain(
      "A value in another form is refused, naming the `UI-NNNN` shape and the value received, and is never normalised.",
    );
    const preflight = flat(await read(tree, "step/prototyping-preflight/STEP.md"));
    expect(preflight).toContain(
      "The step checks it against the resolved UI-bearing contracts and stops, naming the ID, when it is not among them.",
    );
    expect(preflight).toContain(
      "an error about `prototyping.primaryUiContract`, refused or unresolved, when the request names the primary contract;",
    );
  });

  // QFAI:AC-0001-0138-01
  // QFAI:EX-0001-0138-02
  it("stops on a refused configured pin instead of picking another contract", async () => {
    const skill = flat(await read(tree, "skill/qfai-prototyping/SKILL.md"));
    expect(skill).toContain(
      "When the configured value is refused and the request names no contract, the run stops before writing anything, naming the key and the value; it does not pick another contract.",
    );
  });

  // QFAI:AC-0001-0114-03
  // QFAI:EX-0001-0114-02
  it("writes nothing and says so when no UI-bearing contract resolves", async () => {
    const preflight = flat(await read(tree, "step/prototyping-preflight/STEP.md"));
    expect(preflight).toContain(
      "With zero UI-bearing contracts the run ends here, writes nothing, and says that no UI-bearing UI contract was resolved.",
    );
  });

  // QFAI:AC-0001-0097-01
  // QFAI:EX-0001-0097-01
  it("names an owner for implementation, review scoring and build, with no fixed capture identity", async () => {
    const table = section(
      await read(tree, "step/prototyping-loop/STEP.md"),
      "Delegation Scope Table",
    );
    expect(table).toContain("| Generation and implementation ");
    expect(table).toContain("| Live Playwright review and evaluation scoring ");
    expect(table).toContain("| Build ");
    expect(table).not.toMatch(/\|\s*[^|]*capture[^|]*\|/i);
    expect(flat(table)).toContain("There is no fixed capture identity");
  });

  // QFAI:AC-0001-0097-02
  // QFAI:EX-0001-0097-02
  it("has the session generate and the reviewer score, and reports a swapped assignment before either runs", async () => {
    const table = flat(
      section(await read(tree, "step/prototyping-loop/STEP.md"), "Delegation Scope Table"),
    );
    expect(table).toContain(
      "The session agent generates, implements and builds; `product-surface-reviewer` reviews, started from a fresh context and a black-box brief, never with the session's conversation.",
    );
    const loop = flat(await read(tree, "step/prototyping-loop/STEP.md"));
    expect(loop).toContain(
      "Report an assignment that gives review scoring to the session agent, or generation to the reviewer, before either runs.",
    );
  });

  // QFAI:AC-0001-0099-01
  // QFAI:EX-0001-0099-01
  // QFAI:EX-0001-0099-02
  it("records the execution plan before the first review", async () => {
    const table = flat(
      section(await read(tree, "step/prototyping-loop/STEP.md"), "Delegation Scope Table"),
    );
    expect(table).toContain(
      "Record `targetIterations`, `evaluationAxesSource`, `delegationMap` and `plannedAt` in `.qfai/prototype/progress.md` before the first review.",
    );
  });

  // QFAI:AC-0001-0102-01
  // QFAI:AC-0001-0103-01
  // QFAI:EX-0001-0102-01
  // QFAI:EX-0001-0103-01
  it("gives the reviewer its mandatory inputs and every DESIGN.md category to check", async () => {
    const prompt = flat(await read(tree, "skill/qfai-prototyping/references/reviewer-prompt.md"));
    expect(prompt).toContain(
      "A screenshot or HTML snapshot, only when one was taken. Name any mandatory input you did not receive in a finding.",
    );
    expect(prompt).toContain("The layout anti-pattern registry the package ships.");
    expect(prompt).toContain(
      "Check the prototype against the remaining `DESIGN.md` categories, and name each mismatch in a finding or in `designMdViolations[]`.",
    );
  });

  // QFAI:AC-0001-0105-03
  // QFAI:EX-0001-0105-01
  it("scores on a closed four-value scale and rejects any other value", async () => {
    const prompt = flat(await read(tree, "skill/qfai-prototyping/references/reviewer-prompt.md"));
    expect(prompt).toContain(
      "Score each axis `weak`, `acceptable`, `strong`, or `exceptional` from the live review. The scale carries no ordinal index, and any other value is not a score: a summary carrying one is rejected and written again before the prototype is put to the user.",
    );
    for (const axis of [
      "informationArchitecture",
      "navigationFlow",
      "usability",
      "functionality",
    ]) {
      expect(prompt).toContain(`${axis}: "weak" | "acceptable" | "strong" | "exceptional";`);
    }
  });

  // QFAI:AC-0001-0107-01
  // QFAI:EX-0001-0107-01
  it("puts the four axes on the summary only, with no weighted score deciding completion", async () => {
    const prompt = flat(await read(tree, "skill/qfai-prototyping/references/reviewer-prompt.md"));
    const schema = flat(
      await read(tree, "skill/qfai-prototyping/references/review-payload-schema.md"),
    );
    expect(prompt).toContain("The four scores belong to the per-iteration summary");
    expect(prompt).toContain("Do not use numeric AC-pass or transition-pass percentages");
    expect(schema).toContain("It carries no rating");
    expect(schema).not.toMatch(/informationArchitecture|navigationFlow/);
  });

  // QFAI:AC-0001-0114-02
  // QFAI:EX-0001-0114-03
  it("covers every UI-bearing contract in one invocation without asking for a primary", async () => {
    const grill = flat(await read(tree, "step/prototyping-grill/STEP.md"));
    expect(grill).toContain(
      "One invocation covers all of them: it does not ask which contract is primary, and reads no spec-level marker.",
    );
  });

  it("stops on a screen ID that cannot be a file name", async () => {
    const preflight = flat(await read(tree, "step/prototyping-preflight/STEP.md"));
    expect(preflight).toContain(
      "Confirm every declared screen ID matches `[A-Za-z0-9._-]+` and does not contain `..`. The loop builds file names from it, so an ID that fails either test stops the run, naming the contract and the ID.",
    );
  });

  it("checks the target URL locally in doctor and checks reachability in preflight", async () => {
    const preflight = flat(await read(tree, "step/prototyping-preflight/STEP.md"));
    expect(preflight).toContain("Doctor checks the target URL's format without contacting it.");
    expect(preflight).toContain(
      "the preflight sends one `GET` to exactly that URL without following redirects, and waits up to 3 seconds. A status from 200 to 399 passes. Any other status or no answer stops the preflight.",
    );
    expect(preflight).toContain("and all required target requests pass.");
    expect(preflight).toContain("can answer 404 on `/`, so pass a URL that answers 200");
  });

  it("probes the project's Playwright launcher and reports a missing one instead of installing it", async () => {
    const preflight = flat(await read(tree, "step/prototyping-preflight/STEP.md"));
    const launcherProbe = preflight.match(
      /- Probe the project's own Playwright launcher.*?(?= - When that check fails)/,
    )?.[0];
    expect(launcherProbe).toContain(
      "Probe the project's own Playwright launcher through the `prototyping.playwrightCli` check of `npx qfai doctor --profile prototyping`.",
    );
    expect(launcherProbe).toContain(
      "It probes `node_modules/.bin/playwright`, including its Windows variants, then `npx --no-install playwright --version`.",
    );
    expect(launcherProbe).toMatch(/\. Use the resolved launcher throughout the loop\./);
    expect(launcherProbe).not.toMatch(/scripts\/|\bPATH\b/);
    expect(preflight).toContain(
      "When that check fails, install nothing. The step stops and reports the missing Playwright launcher as a prerequisite",
    );
    expect(preflight).not.toMatch(/npm i(nstall)? |pnpm add|yarn add/);
  });

  it("serves the iteration it reviews and checks each payload before writing it", async () => {
    const loop = flat(await read(tree, "step/prototyping-loop/STEP.md"));
    expect(loop).toContain(
      "**Build** (the session agent). Serves `.qfai/prototype/` at the URL preflight checked, starting the server on the first iteration and keeping it running for the loop, and hands `<url>/iter-NN/` to the reviewer.",
    );
    expect(loop).toContain(
      "It starts from the primary UI contract preflight resolved: the one the request names, else `prototyping.primaryUiContract`.",
    );
    expect(loop).toContain(
      "Each payload is checked against the closed schema before it is written, and one that does not conform is asked for again.",
    );
    // The reviewer runs read-only, so the session agent writes what it returns.
    expect(loop).toContain(
      "**Session agent.** Writes each payload to `iter-NN/<ui-contract-id>/<screen>.review.json` and the summary to `iter-NN/review.json`.",
    );
    const schema = flat(
      await read(tree, "skill/qfai-prototyping/references/review-payload-schema.md"),
    );
    expect(schema).toContain(
      "The session agent writes the pair's payload itself, with `sessionStatus` `launchFailed` or `retryExhausted`,",
    );
  });

  // QFAI:AC-0001-0108-01
  // QFAI:EX-0001-0108-01
  it("caps informationArchitecture at acceptable when a layout anti-pattern is detected", async () => {
    const reviewer = flat(await read(tree, "skill/qfai-prototyping/references/reviewer-prompt.md"));
    expect(reviewer).toContain(
      "Any entry in `layoutAntiPatternsDetected[]` caps `informationArchitecture` at `acceptable`.",
    );
    const loop = flat(await read(tree, "step/prototyping-loop/STEP.md"));
    expect(loop).toContain(
      "A summary whose `layoutAntiPatternsDetected[]` is not empty scores `informationArchitecture` at most `acceptable`; a higher score is written as `acceptable`.",
    );
  });

  // QFAI:AC-0001-0095-01
  // QFAI:EX-0001-0095-01
  it("writes the handoff as a CLI-HANDOFF record with the prototyping extension fields", async () => {
    const handoff = flat(await read(tree, "skill/qfai-prototyping/references/handoff.md"));
    const rule = flat(await read(tree, "rule/ui-definition-protocol.md"));
    expect(handoff).toContain("Write a record of the canonical handoff schema, CLI-HANDOFF.");
    expect(handoff).toContain("The prototyping handoff carries three of its own:");
    for (const field of ["finalArtifact", "procurement", "implementationNotes"]) {
      expect(handoff).toContain(`"${field}":`);
    }
    expect(handoff).not.toMatch(/mustPreserve|mayAdapt|mustNotCopy/);
    expect(rule).toContain("`.qfai/prototype/final/handoff.json`");
    expect(rule).toContain("root `DESIGN.md`");
    expect(rule).toContain("| Prototype handoff, when a prototyping loop ran |");
  });

  // QFAI:AC-0001-0095-01
  // QFAI:EX-0001-0095-02
  it("writes a restyle handoff in its short form, which the implementer reads", async () => {
    const handoff = flat(await read(tree, "skill/qfai-prototyping/references/handoff.md"));
    const restyle = section(
      await read(tree, "skill/qfai-prototyping/references/handoff.md"),
      "Restyle handoff",
    );
    for (const field of ["iterationKind", "liveRoutes", "entryPoints", "implementationNotes"]) {
      expect(restyle).toContain(`"${field}":`);
    }
    expect(restyle).not.toMatch(/"finalArtifact":|"procurement":/);
    expect(handoff).toContain(
      "`final/handoff.json` takes this short form in place of `finalArtifact` and `procurement`:",
    );
    const restyleRead =
      "or, for a `restyle` handoff, its `liveRoutes` (compare in the running app) and `entryPoints`";
    expect(flat(await read(tree, "agent/product-surface-reviewer.md"))).toContain(restyleRead);
    expect(flat(await read(tree, "rule/ui-definition-protocol.md"))).toContain(restyleRead);
    const implement = flat(await read(tree, "skill/qfai-implement/references/ui-affecting.md"));
    expect(implement).toContain(
      "or, for a restyle, its live routes, its stylesheet and motion entry points and the implementation notes.",
    );
  });

  // QFAI:AC-0001-0114-01
  it("admits a Markdown UI responsibility or the declared screens of a structured contract", async () => {
    const grill = flat(await read(tree, "step/prototyping-grill/STEP.md"));
    expect(grill).toContain(
      "A Markdown UI contract contributes its declared responsibility to the loop. Derive screen routes and interactions in the prototype. Existing YAML contracts contribute their declared screens.",
    );
  });

  // QFAI:AC-0001-0105-02
  it("derives the pivot directive from the open count of the latest reviews", async () => {
    const prompt = flat(await read(tree, "skill/qfai-prototyping/references/reviewer-prompt.md"));
    expect(prompt).toContain(
      "Let `open(r)` be the total length of `r.blockingFindings` plus `r.layoutAntiPatternsDetected`.",
    );
    expect(prompt).toContain(
      "`open(latest) > 0` AND `open(latest) >= open(prior)` AND `open(prior) >= open(prior2)` → `pivot`.",
    );
    expect(prompt).toContain(
      "Else if a prior review exists AND `open(latest) < open(prior)` → `continue`.",
    );
    expect(prompt).toContain("- Else → `refine`.");
  });

  // QFAI:AC-0001-0116-03
  // QFAI:EX-0001-0116-04
  it("exercises every primary menu entry and keeps an unreachable one as critique", async () => {
    const prompt = flat(await read(tree, "skill/qfai-prototyping/references/reviewer-prompt.md"));
    expect(prompt).toContain("Menu reachability is part of this axis, not a fifth one");
    expect(prompt).toContain(
      "exercise every primary menu entry the UI contract declares at least once in your Playwright session, and record what each entry reached in `menuReachabilityFeel`.",
    );
    expect(prompt).toContain("An unreachable entry is critique there, not a blocking finding.");
  });

  // QFAI:AC-0001-0116-04
  // QFAI:EX-0001-0116-06
  it("blocks on a floor part the run's screen lacks and keeps an earlier gap as critique", async () => {
    const prompt = flat(await read(tree, "skill/qfai-prototyping/references/reviewer-prompt.md"));
    expect(prompt).toContain(
      "`.agents/rules/interface-clarity.md#what-a-business-screen-always-has`",
    );
    expect(prompt).not.toContain("business-ui-patterns.md");
    expect(prompt).toContain(
      "an app shell whose navigation shows where the user is, a way back from a screen below the top level, and the empty, loading, error and success states",
    );
    expect(prompt).toContain("whether or not the UI contract names the part");
    expect(prompt).toContain(
      "A part left out with a recorded reason is not a finding. The reason is in one of three places:",
    );
    expect(prompt).toContain(
      "a part the screen leaves out: a `{ part, reason }` entry in the `omitted` list of the screen's UI contract;",
    );
    expect(prompt).toContain(
      "a state the screen cannot be in: `none` under the screen's `states`;",
    );
    expect(prompt).toContain(
      "a once-per-application part such as the app shell: an entry on the app frame's contract, the UI contract that holds the app shell and the home, not on the screen's.",
    );
    expect(prompt).toContain("unless the contract records `none` for it under `states`.");
    expect(prompt).toContain(
      "a scoped run: the confirmed `final/index.html` its first iteration copies;",
    );
    expect(prompt).toContain(
      "a `restyle`: each route's baseline, `.qfai/prototype/baseline/<ui-contract-id>/<screen>.txt`, and the audit lines `progress.md` records before iteration 00. A part they do not show counts as already missing; only a part the baseline shows and the restyle drops blocks;",
    );
    expect(prompt).toContain(
      "an unscoped `prototype` run: nothing, so every screen it reviews and its shell are the run's own.",
    );
    expect(prompt).toContain(
      "A part left out with no recorded reason is a blocking finding when it is missing from a screen the run adds or changes, or when the run removes it.",
    );
    expect(prompt).toContain(
      "A part that was already missing before the run is critique: it goes in `proseCritique`, naming the screen and the part.",
    );
    expect(prompt).toContain(
      "A missing or broken shell blocks only when the run adds or alters the shell, or removes one `final/index.html` had. When the prototype the run started from had no shell, its absence is critique, naming every screen it affects, the ones the run adds included, unless a shell component is in the run scope.",
    );
    expect(prompt).toContain(
      "A missing state counts once: record it as a `lap-007-state-not-represented` detection, not also as a blocking finding",
    );
    expect(prompt).toContain(
      "A render-check screen is checked only as [Inputs](#inputs) says, and a screen whose UI contract declares `surface: marketing` is not held to this floor.",
    );
    expect(prompt).toContain(
      "The floor's other parts, such as feedback after a change and how a list behaves, are left to the `product-surface-reviewer` at implementation review.",
    );
    expect(prompt).toContain(
      "Outside these cases, an observation that something could be better is not a finding.",
    );
    expect(prompt).toContain(
      "The business-screen floor requires the state, or the screen contract declares it",
    );
    expect(prompt).not.toContain("at least two modal states");
    expect(prompt).toContain(
      "one that was already missing before the run is critique, not a detection",
    );
  });
});

describe("the qfai command", () => {
  // QFAI:AC-0001-0228-01
  // QFAI:AC-0001-0228-03
  // QFAI:EX-0001-0228-01
  // QFAI:EX-0001-0228-04
  it("has no prototyping command group", async () => {
    for (const action of ["preflight", "iterate", "certify", "rescope", "show-ui-contract"]) {
      expect(await exitCodeOf(["prototyping", action])).toBe(EXIT_CODES.findings);
    }
  });

  // QFAI:AC-0001-0138-01
  // QFAI:EX-0001-0138-01
  it("accepts only a full UI-NNNN pin and keeps it unchanged", async () => {
    for (const value of ["0001", "UI-1"]) {
      await withConfig(`prototyping:\n  primaryUiContract: "${value}"\n`, async (root) => {
        const loaded = await loadConfig(root);
        expect(loaded.config.prototyping?.primaryUiContract).toBeUndefined();
        const message = readRejectedPrimaryUiContract(loaded);
        expect(message).toContain("UI-NNNN");
        expect(message).toContain(`"${value}"`);
      });
    }
    await withConfig("prototyping:\n  primaryUiContract: UI-0001\n", async (root) => {
      const loaded = await loadConfig(root);
      expect(loaded.config.prototyping?.primaryUiContract).toBe("UI-0001");
      expect(readRejectedPrimaryUiContract(loaded)).toBeUndefined();
    });
  });

  // QFAI:AC-0001-0138-01
  // QFAI:EX-0001-0138-02
  it("names the key and the value of a refused configured pin", async () => {
    await withConfig("prototyping:\n  primaryUiContract: CON-UI-0002\n", async (root) => {
      const loaded = await loadConfig(root);
      expect(loaded.config.prototyping?.primaryUiContract).toBeUndefined();
      const message = readRejectedPrimaryUiContract(loaded);
      expect(message).toContain("prototyping.primaryUiContract");
      expect(message).toContain('"CON-UI-0002"');
    });
  });
});
