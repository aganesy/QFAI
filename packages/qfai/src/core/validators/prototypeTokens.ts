/**
 * Warnings for a current prototype page whose colours, font families, radii and shadows root
 * `DESIGN.md` does not state.
 *
 * A prototype is built from `DESIGN.md` before any product code imports a theme, so the check
 * asks for no committed design catalogue: a `DESIGN.md` that parses is enough. One that is
 * absent or does not parse is reported elsewhere, and nothing here compares against it.
 */

import path from "node:path";

import { ROOT_DESIGN_MD, readDesignSource } from "../uiux/designCatalog.js";
import { scanPrototypeTokens, type PrototypeTokenFinding } from "../uiux/prototypeTokens.js";
import type { Issue } from "../types.js";
import { selectPrototypePages } from "./uiPlainText.js";
import { issue, readSafe } from "./utils.js";

const RULE = "uiux.prototypeTokens";
const USE_TOKEN = `Use a utility or variable of the generated theme. A value the brand lacks is a ${ROOT_DESIGN_MD} decision, not a value in the page.`;
const USE_THEME =
  "Run `qfai catalog design`, then make the `@theme` block of `.qfai/catalog/theme.css` the only one in the page's `text/tailwindcss` style element, and set none of its properties elsewhere.";

export async function validatePrototypeTokens(root: string): Promise<Issue[]> {
  const pages = await selectPrototypePages(root);
  if (pages.length === 0) return [];
  const source = await readDesignSource(root);
  if (source.state !== "read") return [];
  const issues: Issue[] = [];
  for (const page of pages) {
    const scan = scanPrototypeTokens(await readSafe(path.join(root, page)), source.design);
    if (scan.theme === "differs") {
      issues.push(
        issue(
          "QFAI-DCAT-008",
          `The \`@theme\` block of the page is not the one \`qfai catalog design\` writes for the current ${ROOT_DESIGN_MD}.`,
          "warning",
          page,
          RULE,
          undefined,
          "canonical",
          USE_THEME,
        ),
      );
    }
    for (const finding of scan.findings) issues.push(tokenIssue(finding, page));
  }
  return issues;
}

/** One finding as an issue. Each rule code is written out, so the rule-ownership scan sees it. */
function tokenIssue({ kind, found, unthemed }: PrototypeTokenFinding, page: string): Issue {
  const where = unthemed
    ? `names a token, but the page does not hold the generated \`@theme\` block, so it takes Tailwind's own value`
    : `is not one ${ROOT_DESIGN_MD} states`;
  const fix = unthemed ? USE_THEME : USE_TOKEN;
  const said = (noun: string): string => `The ${noun} \`${found}\` ${where}.`;
  switch (kind) {
    case "color":
      return issue(
        "QFAI-DCAT-004",
        said("colour"),
        "warning",
        page,
        RULE,
        undefined,
        "canonical",
        fix,
      );
    case "font":
      return issue(
        "QFAI-DCAT-005",
        said("font family"),
        "warning",
        page,
        RULE,
        undefined,
        "canonical",
        fix,
      );
    case "radius":
      return issue(
        "QFAI-DCAT-006",
        said("radius"),
        "warning",
        page,
        RULE,
        undefined,
        "canonical",
        fix,
      );
    case "shadow":
      return issue(
        "QFAI-DCAT-007",
        said("shadow"),
        "warning",
        page,
        RULE,
        undefined,
        "canonical",
        fix,
      );
  }
}
