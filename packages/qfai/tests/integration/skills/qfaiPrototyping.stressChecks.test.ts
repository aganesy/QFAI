/**
 * The prototype reviewer makes stress checks at the edges the contracts and
 * the component catalogue name.
 *
 * The reviewer is a sub-agent the `/qfai-prototyping` skill starts, so the
 * shipped reference and the step that passes it are the behaviour under test.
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
const REFERENCES = "skill/qfai-prototyping/references";

/** Wrap-tolerant text: a rule is matched as one sentence, not by its wrap column. */
const flat = (text: string): string => text.replace(/\s*\n\s*/g, " ");

const read = async (tree: string, relative: string): Promise<string> =>
  flat(await readFile(path.join(repoRoot, tree, relative), "utf-8"));

describe.each(TREES)("%s", (tree) => {
  // QFAI:AC-0001-0321-01
  // QFAI:EX-0001-0321-01
  // QFAI:EX-0001-0321-02
  // QFAI:EX-0001-0321-03
  // QFAI:EX-0001-0321-04
  // QFAI:EX-0001-0321-05
  // QFAI:EX-0001-0321-06
  it("passes the stress checks in an iteration without variants, for the pairs reviewed in full", async () => {
    const loop = await read(tree, "step/prototyping-loop/STEP.md");
    const checks = await read(tree, `${REFERENCES}/stress-checks.md`);
    const reviewer = await read(tree, `${REFERENCES}/reviewer-prompt.md`);
    const generator = await read(tree, `${REFERENCES}/generator-prompt.md`);

    expect(loop).toContain(
      "Pass it to the reviewer in every iteration that has no variants, and never to a variant's reviewer.",
    );
    expect(loop).toContain(
      "In an iteration with no variants the reviewer also makes the stress checks on each pair it reviews in full, and records what fails as the stress checks reference says.",
    );
    expect(loop).toContain(
      "In an iteration with no variants, the stress checks reference, and with it: `.qfai/assistant/rule/references/base-components.yaml`; the output of `npx qfai catalog components --brief` when `.qfai/catalog/components.yaml` is committed; and the UI contract with the contracts its `x-qfai-depends-on` names",
    );
    expect(reviewer).toContain(
      "The stress checks, when the session agent passes them: make them on each pair you review in full, after the task walk.",
    );
    expect(checks).toContain(
      "Make them on each `(UI contract, screen)` pair you review in full, after the walk of its primary tasks, whatever `surface` the screen declares.",
    );
    expect(checks).toContain(
      "on a render-check screen of a scoped run. A run whose scope names components only has no pair reviewed in full, so it has no stress check.",
    );
    expect(checks).toContain("The time they take counts in the pair's `wallTimeSec`.");
    expect(generator).toContain(
      "In every iteration without variants, the reviewer shows each screen at 320 CSS pixels wide, at 200% zoom, with one row and a full page of rows, and with each data text at its declared length and as one unbroken string.",
    );
    expect(generator).toContain(
      "Mark each region built from a listed component or a base component catalogue entry with `data-qfai-part`, its value the component's name or the entry's `id`.",
    );
  });

  // QFAI:AC-0001-0321-02
  // QFAI:EX-0001-0321-07
  // QFAI:EX-0001-0321-08
  it("has the reviewer make each case in its own session", async () => {
    const checks = await read(tree, `${REFERENCES}/stress-checks.md`);

    expect(checks).toContain(
      "You make each case yourself, in your own Playwright session, on the page as it is served. The generator builds no switch for it.",
    );
    expect(checks).toContain(
      "Reload the route before each of the five checks, so one check's cases never carry into the next.",
    );
    expect(checks).toContain(
      "change what it shows, and never send a case through a control that saves.",
    );
  });

  // QFAI:AC-0001-0321-03
  // QFAI:EX-0001-0321-09
  // QFAI:EX-0001-0321-10
  // QFAI:EX-0001-0321-11
  // QFAI:EX-0001-0321-12
  // QFAI:EX-0001-0321-13
  it("reads each edge from the catalogue, a contract or a published criterion", async () => {
    const checks = await read(tree, `${REFERENCES}/stress-checks.md`);

    expect(checks).toContain(
      "Bring one instance of each marked part into each state its entry lists that the screen offers a way into",
    );
    expect(checks).toContain("A state the screen offers no way into is not checked.");
    expect(checks).toContain(
      "The screen's empty, loading, error and success states stay with `lap-007-state-not-represented` and are not recorded again.",
    );
    expect(checks).toContain(
      "A `restyle` iteration's running app carries no mark, so this check is not made there.",
    );
    expect(checks).toContain(
      "For one row, remove all but the first. For more, repeat the rows the page has, in order, up to the count.",
    );
    expect(checks).toContain("as many rows as its `pagination` states for a page.");
    expect(checks).toContain(
      "Its declared length is the one the element's `validations` state in the UI contract, or else the `maxLength` or column length a contract that the UI contract's `x-qfai-depends-on` names declares for the field. Where several declare one, take the smallest.",
    );
    expect(checks).toContain(
      "one unbroken string, with no space, wider than the element that holds it, cut to the declared length when there is one.",
    );
    expect(checks).toContain(
      "Set the viewport to 320 by 640 CSS pixels (WCAG 2.2 success criterion 1.4.10, Reflow) and walk the primary tasks once.",
    );
    expect(checks).toContain(
      "Set the viewport to 640 by 360 CSS pixels, which lays out as a 1280 by 720 window zoomed to 200% (WCAG 2.2 success criterion 1.4.4, Resize Text)",
    );
  });

  // QFAI:AC-0001-0321-04
  // QFAI:EX-0001-0321-14
  // QFAI:EX-0001-0321-15
  // QFAI:EX-0001-0321-16
  // QFAI:EX-0001-0321-17
  it("invents no length and no row count, and names what it could not make", async () => {
    const checks = await read(tree, `${REFERENCES}/stress-checks.md`);

    expect(checks).toContain(
      "Where nothing declares a length, or you cannot tell which field a text shows, the first case is not made and no length is invented for it: report the field as one no contract bounds. The unbroken string is still tried.",
    );
    expect(checks).toContain(
      "Where that length is too short to be wider than the element, this case is not made.",
    );
    expect(checks).toContain(
      "Where `pagination` is `none` or states no number, the second case is not made: report that the element states no row count.",
    );
    expect(checks).toContain("A case the app re-renders away is one you could not make.");
    expect(checks).toContain("and a case or check you could not make, with the reason.");
  });

  // QFAI:AC-0001-0321-05
  // QFAI:EX-0001-0321-18
  // QFAI:EX-0001-0321-19
  // QFAI:EX-0001-0321-20
  // QFAI:EX-0001-0321-21
  // QFAI:EX-0001-0321-22
  // QFAI:EX-0001-0321-23
  // QFAI:EX-0001-0321-24
  // QFAI:EX-0001-0321-25
  // QFAI:EX-0001-0321-26
  // QFAI:EX-0001-0321-27
  // QFAI:EX-0001-0321-28
  // QFAI:EX-0001-0321-29
  it("records a failure the run made as a blocking finding, and any other result as critique", async () => {
    const checks = await read(tree, `${REFERENCES}/stress-checks.md`);

    expect(checks).toContain(
      "A failure is one line in the pair's `blockingFindings` for each element and defect, not for each case: the screen, `stress check` and its number, the element, what broke and the correction.",
    );
    expect(checks).toContain(
      "In a scoped run, make a failing case again on the same route under `<url>/final/`: where it fails there too, it goes in the summary's `proseCritique` instead.",
    );
    expect(checks).toContain(
      "In a `restyle` iteration every failure goes there, since nothing records how the app stood these checks before the restyle.",
    );
    expect(checks).toContain(
      "These go in the summary's `proseCritique` and never block: a field no contract bounds, a list that states no row count, a component shown in more forms than it lists",
    );
    expect(checks).toContain(
      "Wrapping is not a failure. Nor is truncation with a way to read the whole value that a keyboard and a touch screen reach, such as a link to its detail or an expand control; a `title` attribute alone is not such a way.",
    );
    expect(checks).toContain(
      "Where root `DESIGN.md` sets `table_narrow: stack`, a table that scrolls instead of stacking fails, on that file's authority;",
    );
    expect(checks).toContain(
      "one text or control covers another so that it cannot be read or operated, and neither scrolling nor closing the covering part uncovers it;",
    );
    expect(checks).toContain(
      "a part's state does not differ from the entry's other states, or a base catalogue part does not render as its entry says.",
    );
    expect(checks).toContain(
      "When a prior review the `pivotDirective` rule compares was made without these checks, as a variant's is, count `open(latest)` without the stress check lines.",
    );
    expect(checks).toContain("The payload schema is unchanged: a stress check adds no key.");
  });
});
