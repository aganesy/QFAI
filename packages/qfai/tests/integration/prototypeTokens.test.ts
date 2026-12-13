/**
 * Acceptance of the prototype token check: the warnings `validateProject` raises for a current
 * prototype page whose colours, fonts, radii and shadows root `DESIGN.md` does not state, over a
 * project whose root holds the shipped sample `DESIGN.md`.
 */

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { parseDesignMd } from "../../src/core/design/designMd.js";
import type { Issue, ValidationProfile } from "../../src/core/types.js";
import { renderTheme } from "../../src/core/uiux/designCatalog.js";
import { validateProject } from "../../src/core/validate.js";
import { getInitAssetsDir } from "../../src/shared/assets.js";

const roots: string[] = [];
const ASSISTANT = path.join(getInitAssetsDir(), ".qfai", "assistant");
const PROTOTYPING = path.join(ASSISTANT, "skill", "qfai-prototyping");
const SAMPLE = path.join(PROTOTYPING, "templates", "DESIGN.md.sample");
const ITER_00 = ".qfai/prototype/iter-00/index.html";
const ITER_01 = ".qfai/prototype/iter-01/index.html";
const FINAL = ".qfai/prototype/final/index.html";

afterEach(async () => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root) await rm(root, { recursive: true, force: true });
  }
});

/** A project selecting `src/**`, with the shipped sample as its `DESIGN.md` unless one is given. */
async function projectWith(files: Readonly<Record<string, string | null>>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "qfai-prototype-tokens-at-"));
  roots.push(root);
  const all: Record<string, string | null> = {
    "qfai.config.yaml": 'uiux:\n  surfacePaths: ["src/**"]\n',
    "DESIGN.md": await readFile(SAMPLE, "utf-8"),
    ...files,
  };
  for (const [name, content] of Object.entries(all)) {
    if (content === null) continue;
    const file = path.join(root, ...name.split("/"));
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content, "utf-8");
  }
  return root;
}

/** A page whose head holds the given markup and whose body holds one element per attribute. */
function page(attributes: readonly string[], head = ""): string {
  const elements = attributes.map((attribute) => `    <div ${attribute}>Total</div>`).join("\n");
  return `<!doctype html>\n<html lang="en">\n  <head>\n${head}\n  </head>\n  <body>\n${elements}\n  </body>\n</html>\n`;
}

/** The prototype token findings of a run. */
async function tokenFindings(
  root: string,
  profile: ValidationProfile = "prototyping",
): Promise<Issue[]> {
  const result = await validateProject(root, undefined, { profile });
  return result.issues.filter((found) => /^QFAI-DCAT-00[4-8]$/.test(found.code));
}

const named = (issues: readonly Issue[], code: string): string[] =>
  issues
    .filter((found) => found.code === code)
    .map((found) => /`([^`]+)`/.exec(found.message)?.[1] ?? "")
    .sort();

const COLOUR_HEAD =
  "    <style>\n      .card { color: #12ab56; &:hover { color: inherit } }\n      #add { color: #1f2937 }\n    </style>";
const COLOUR_BODY = [
  'style="color: #12ab56"',
  'style="background: rgb(18 171 86)"',
  'style="color: hsl(140 80% 37%)"',
  'style="color: red"',
  'style="background: white"',
  'class="bg-[#12ab57]"',
  'class="hover:text-blue-500"',
  'class="bg-black/50"',
  'style="color: #1f2937"',
  'style="background: rgb(31 41 55)"',
  'class="bg-[#1f2937]"',
  'style="color: currentColor"',
  'style="background: transparent"',
  'style="background: color-mix(in oklab, var(--color-primary) 50%, transparent)"',
];
const COLOUR_PAGE = page(COLOUR_BODY, COLOUR_HEAD);
const COLOURS = [
  "#12ab56",
  "bg-[#12ab57]",
  "bg-black/50",
  "hsl(140 80% 37%)",
  "red",
  "rgb(18 171 86)",
  "text-blue-500",
  "white",
];

async function sampleTheme(designMd?: string): Promise<string> {
  const parsed = parseDesignMd(designMd ?? (await readFile(SAMPLE, "utf-8")));
  if ("error" in parsed) throw new Error(parsed.error.message);
  const text = renderTheme(parsed.data);
  return text.slice(text.indexOf("@theme"));
}

// QFAI:AC-0001-0312-09
describe("a value a prototype page writes that DESIGN.md does not state is a warning", () => {
  // QFAI:EX-0001-0312-26
  it("warns once for each colour value as written, in every form", async () => {
    const root = await projectWith({ [ITER_00]: COLOUR_PAGE });
    const found = await tokenFindings(root);
    expect(named(found, "QFAI-DCAT-004")).toEqual(COLOURS);
    expect(found).toHaveLength(COLOURS.length);
    expect(found.every((one) => one.severity === "warning" && one.file === ITER_00)).toBe(true);
  });

  // QFAI:EX-0001-0312-27
  it("warns for a font family no token starts with, and for no weight", async () => {
    const root = await projectWith({
      [ITER_00]: page([
        'style="font-family: Georgia, serif"',
        'class="font-[Georgia]"',
        'class="font-serif"',
        'style="font-family: Inter, sans-serif"',
        'style="font-family: inherit"',
        'class="font-[600]"',
        'class="font-[bold]"',
        'class="font-bold"',
      ]),
    });
    const found = await tokenFindings(root);
    expect(named(found, "QFAI-DCAT-005")).toEqual([
      "Georgia, serif",
      "font-[Georgia]",
      "font-serif",
    ]);
    expect(found).toHaveLength(3);
  });

  // QFAI:EX-0001-0312-28
  it("warns for a radius no token holds, as written", async () => {
    const root = await projectWith({
      [ITER_00]: page(
        [
          'style="border-radius: 10px"',
          'style="border-radius: 12px"',
          'class="rounded-[13px]"',
          'class="rounded"',
          'class="rounded-xl"',
          'class="rounded-t-xl"',
          'style="border-radius: 0.5rem"',
          'style="border-radius: 0.5rem 0.5rem 0 0"',
          'style="border-radius: var(--radius-md)"',
          'class="rounded-[0.5rem]"',
          'style="border-radius: 0"',
          'class="rounded-none"',
        ],
        "    <style>\n      .chip { @apply rounded-2xl; }\n    </style>",
      ),
    });
    const found = await tokenFindings(root);
    expect(named(found, "QFAI-DCAT-006")).toEqual([
      "10px",
      "12px",
      "rounded",
      "rounded-2xl",
      "rounded-[13px]",
      "rounded-t-xl",
      "rounded-xl",
    ]);
    expect(found).toHaveLength(7);
  });

  // QFAI:EX-0001-0312-29
  it("warns for a shadow no token holds, and reads a shadow colour utility as a colour", async () => {
    const root = await projectWith({
      [ITER_00]: page([
        'style="box-shadow: 0 4px 6px rgba(0,0,0,0.1)"',
        'class="shadow-[0_4px_6px_rgba(0,0,0,0.1)]"',
        'class="shadow"',
        'class="shadow-xl"',
        'class="drop-shadow-md"',
        'class="shadow-blue-500"',
        'style="box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05)"',
        'class="shadow-[0_1px_2px_rgba(15,23,42,0.05)]"',
        'style="box-shadow: none"',
        'class="shadow-none"',
      ]),
    });
    const found = await tokenFindings(root);
    expect(named(found, "QFAI-DCAT-007")).toEqual([
      "0 4px 6px rgba(0,0,0,0.1)",
      "drop-shadow-md",
      "shadow",
      "shadow-[0_4px_6px_rgba(0,0,0,0.1)]",
      "shadow-xl",
    ]);
    expect(named(found, "QFAI-DCAT-004")).toEqual(["shadow-blue-500"]);
    expect(found).toHaveLength(6);
  });

  // QFAI:EX-0001-0312-30
  it("reads only the current prototype pages, and only beside a DESIGN.md that parses", async () => {
    const latest = await projectWith({ [ITER_00]: COLOUR_PAGE, [ITER_01]: page([]) });
    expect(await tokenFindings(latest)).toEqual([]);

    const final = await projectWith({ [ITER_00]: COLOUR_PAGE, [FINAL]: COLOUR_PAGE });
    const onBoth = await tokenFindings(final);
    expect(onBoth).toHaveLength(2 * COLOURS.length);
    for (const file of [ITER_00, FINAL]) {
      const onPage = onBoth.filter((found) => found.file === file);
      expect(named(onPage, "QFAI-DCAT-004")).toEqual(COLOURS);
    }

    expect(await tokenFindings(await projectWith({ "src/page.html": COLOUR_PAGE }))).toEqual([]);

    const sample = await readFile(SAMPLE, "utf-8");
    const invalid = sample.replace("archetype: tech", "archetype: loud");
    expect(invalid).not.toBe(sample);
    const unparsed = await projectWith({ [ITER_00]: COLOUR_PAGE, "DESIGN.md": invalid });
    expect(await tokenFindings(unparsed)).toEqual([]);
    const absent = await projectWith({ [ITER_00]: COLOUR_PAGE, "DESIGN.md": null });
    expect(await tokenFindings(absent)).toEqual([]);
  });

  // QFAI:EX-0001-0312-30
  it("runs in the prototyping, saas-package, verify and full profiles only", async () => {
    const root = await projectWith({ [ITER_00]: COLOUR_PAGE });
    for (const profile of ["prototyping", "saas-package", "verify", "full"] as const) {
      expect(named(await tokenFindings(root, profile), "QFAI-DCAT-004")).toEqual(COLOURS);
    }
    for (const profile of ["discussion", "sdd", "atdd", "tdd", "drift"] as const) {
      expect(await tokenFindings(root, profile)).toEqual([]);
    }
  });
});

// QFAI:AC-0001-0312-10
describe("a token utility counts only under the generated theme", () => {
  const body = ['class="rounded-md shadow-sm font-sans bg-primary"'];
  const themed = (block: string, more = ""): string => {
    const indented = block.trimEnd().split("\n").join("\r\n      ");
    const style = `    <style type="text/tailwindcss">\r\n      ${indented}\r\n    </style>`;
    return page(body, style + more);
  };
  const expectStale = (found: readonly Issue[]): void => {
    expect(found.map((one) => one.code)).toEqual(["QFAI-DCAT-008"]);
    expect(found[0]).toMatchObject({ severity: "warning", file: ITER_00 });
    const said = `${found[0]?.message} ${found[0]?.suggested_action}`;
    expect(said).toContain("qfai catalog design");
    expect(said).toContain(".qfai/catalog/theme.css");
  };

  // QFAI:EX-0001-0312-31
  it("raises nothing under the block the command writes, however it is indented", async () => {
    const root = await projectWith({ [ITER_00]: themed(await sampleTheme()) });
    expect(await tokenFindings(root)).toEqual([]);
  });

  // QFAI:EX-0001-0312-31
  it("warns for each token utility on a page with no theme block", async () => {
    const found = await tokenFindings(await projectWith({ [ITER_00]: page(body) }));
    expect(found.map((one) => one.code).sort()).toEqual([
      "QFAI-DCAT-005",
      "QFAI-DCAT-006",
      "QFAI-DCAT-007",
    ]);
    expect(named(found, "QFAI-DCAT-005")).toEqual(["font-sans"]);
    expect(named(found, "QFAI-DCAT-006")).toEqual(["rounded-md"]);
    expect(named(found, "QFAI-DCAT-007")).toEqual(["shadow-sm"]);
  });

  // QFAI:EX-0001-0312-31
  it("warns once for a theme block DESIGN.md has moved on from", async () => {
    const sample = await readFile(SAMPLE, "utf-8");
    const root = await projectWith({
      [ITER_00]: themed(await sampleTheme()),
      "DESIGN.md": sample.replace('"#1F2937"', '"#202938"'),
    });
    expectStale(await tokenFindings(root));
  });

  // QFAI:EX-0001-0312-31
  it("warns once for a theme property the page sets again outside the block", async () => {
    const override = "\n    <style>\n      :root { --radius-md: 3rem }\n    </style>";
    const root = await projectWith({ [ITER_00]: themed(await sampleTheme(), override) });
    expectStale(await tokenFindings(root));
  });
});

// QFAI:AC-0001-0312-11
describe("a prototype is built on the generated theme and checked by the command", () => {
  // QFAI:EX-0001-0312-32
  it("ships the theme head, the command run and the reviewer's remaining categories", async () => {
    const step = (name: string): Promise<string> =>
      readFile(path.join(ASSISTANT, "step", name, "STEP.md"), "utf-8");
    const reference = (name: string): Promise<string> =>
      readFile(path.join(PROTOTYPING, "references", name), "utf-8");
    const flat = (text: string): string => text.replace(/\s+/g, " ");

    expect(await step("prototyping-preflight")).toContain("npx qfai catalog design");

    const generator = await reference("generator-prompt.md");
    expect(generator).toContain("@tailwindcss/browser@4");
    expect(generator).toContain('<style type="text/tailwindcss">');
    expect(generator).toContain(".qfai/catalog/theme.css");
    expect(generator).not.toContain("tailwind.config");

    const loop = flat(await step("prototyping-loop"));
    expect(loop).toContain("npx qfai validate");
    expect(loop).toContain("npx qfai catalog design");
    expect(loop).toContain("`QFAI-DCAT-004` to `QFAI-DCAT-007`");
    expect(loop).toContain("designMdViolations[]");
    expect(loop).toContain("`QFAI-DCAT-008`");

    const reviewer = flat(await reference("reviewer-prompt.md"));
    expect(reviewer).toContain("`npx qfai validate` reads colours, fonts, radii and shadows");
    expect(reviewer).toContain("the remaining `DESIGN.md` categories");
    expect(reviewer).toContain("In a `restyle` iteration");
  });
});
