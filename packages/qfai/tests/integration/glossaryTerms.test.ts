import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { defaultConfig } from "../../src/core/config.js";
import type { ValidationProfile } from "../../src/core/types.js";
import { validateProject } from "../../src/core/validate.js";
import * as glossaryTerms from "../../src/core/validators/glossaryTerms.js";
import { getInitAssetsDir } from "../../src/shared/assets.js";

vi.mock("../../src/core/validators/glossaryTerms.js", async (importOriginal) => {
  const actual = await importOriginal<typeof glossaryTerms>();
  return { ...actual, readGlossary: vi.fn(actual.readGlossary) };
});

let root: string;
const specs = ".qfai/spec";
const glossaryFile = `${specs}/01_policy/glossary.md`;
const storyFile = `${specs}/02_business-flow/business-flow-0001/user-story-0001-0001/01_User-story.md`;
const contractFile = `${specs}/03_contract/cli/cli-0001-sign-in.md`;
const testFile = "tests/sign-in.test.ts";

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "qfai-glossary-terms-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function put(file: string, text: string): Promise<void> {
  const target = path.join(root, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, text, "utf8");
}

function glossary(rows: string[][], contexts?: string[][]): string {
  const body = rows.map((row) => `| ${row.join(" | ")} |`).join("\n");
  let text = `# Glossary\n\n## Terms\n\n| Term | Definition | Avoid | Context |\n| --- | --- | --- | --- |\n${body}\n`;
  if (contexts) {
    const lines = contexts.map((row) => `| ${row.join(" | ")} |`).join("\n");
    text += `\n## Contexts\n\n| Name | Purpose |\n| --- | --- |\n${lines}\n`;
  }
  return text;
}

async function findings(
  profile: ValidationProfile,
  code: string,
  staleTerms: string[] = [],
  deliberationDir?: string,
  options: { flowIds?: string[]; testFileGlobs?: string[] } = {},
) {
  const config = structuredClone(defaultConfig);
  if (deliberationDir) config.paths.deliberationDir = deliberationDir;
  config.paths.specsDir = specs;
  config.paths.contractsDir = `${specs}/03_contract`;
  config.validation.traceability.testFileGlobs = options.testFileGlobs ?? [
    "tests/**/*.test.ts",
    "tests/**/*_test.py",
  ];
  if (staleTerms.length > 0) config.validation.staleTerms = staleTerms;
  const result = await validateProject(
    root,
    { config, issues: [], configPath: path.join(root, "qfai.config.yaml") },
    { profile, ...(options.flowIds ? { flowIds: options.flowIds } : {}) },
  );
  return result.issues.filter((item) => item.code === code);
}

const customer = ["customer", "A person who buys.", "client, account holder", ""];

async function signInTree(): Promise<void> {
  await put(glossaryFile, glossary([customer]));
  await put(storyFile, "# US-0001-0001: Sign in\n\n## User Story\nThe Client signs in.\n");
  await put(contractFile, "# CLI-0001: Sign in\n\nAn account holder may sign in.\n");
  await put(
    `${specs}/decisions.md`,
    "# Decisions\n\n## Decisions\n\n| ID | Content | Approach |\n| --- | --- | --- |\n| DEC-0001 | Name the buyer | Rejected: client |\n",
  );
}

describe("the glossary table and its contexts", () => {
  // QFAI:EX-0001-0317-01
  // QFAI:AC-0001-0317-01
  it("refuses a two-column table and accepts the four columns with a contexts table", async () => {
    await put(
      glossaryFile,
      "# Glossary\n\n## Terms\n\n| Term | Definition |\n| --- | --- |\n| order | A request. |\n",
    );
    const twoColumn = await findings("sdd", "QFAI-DOCSCHEMA-001");
    expect(twoColumn.length).toBeGreaterThan(0);
    expect(twoColumn.every((item) => item.file === glossaryFile)).toBe(true);
    expect(twoColumn.map((item) => item.message).join("\n")).toMatch(/Avoid|Context/);

    await put(
      glossaryFile,
      glossary([["order", "A request.", "", "Billing"]], [["Billing", "Charging for orders."]]),
    );
    expect(await findings("sdd", "QFAI-DOCSCHEMA-001")).toEqual([]);

    await put(
      glossaryFile,
      "# Glossary\n\n## Terms\n\n| Term | Definition | Avoid | Context | Owner |\n| --- | --- | --- | --- | --- |\n| order | A request. |  |  | ops |\n",
    );
    expect((await findings("sdd", "QFAI-DOCSCHEMA-001")).length).toBeGreaterThan(0);
  });

  // QFAI:EX-0001-0317-02
  it("is the shape qfai init writes", async () => {
    const template = await readFile(
      path.join(
        getInitAssetsDir(),
        ".qfai/assistant/skill/qfai-sdd/templates/spec/01_policy/glossary.md",
      ),
      "utf8",
    );
    expect(template.replace(/\r\n/g, "\n")).toContain("| Term | Definition | Avoid | Context |\n");
  });
});

describe("a rejected synonym in the story tree", () => {
  // QFAI:EX-0001-0317-03
  // QFAI:AC-0001-0317-02
  it("is an error on the line, outside the glossary and the registers", async () => {
    await signInTree();
    const found = await findings("sdd", "QFAI-STORY-022");
    expect(
      found
        .map((item) => [item.file, item.loc?.line, item.refs, item.severity])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      [storyFile, 4, ["client", "customer"], "error"],
      [contractFile, 3, ["account holder", "customer"], "error"],
    ]);
  });

  // QFAI:EX-0001-0317-04
  it("checks nothing for an empty Avoid cell and leaves stale terms a warning", async () => {
    await signInTree();
    await put(glossaryFile, glossary([["customer", "A person who buys.", "", ""]]));
    expect(await findings("sdd", "QFAI-STORY-022", ["client"])).toEqual([]);
    const stale = await findings("sdd", "QFAI-STORY-016", ["client"]);
    expect(stale.map((item) => [item.file, item.severity])).toEqual([[storyFile, "warning"]]);
  });
});

describe("a rejected synonym in a test title", () => {
  // QFAI:EX-0001-0317-05
  // QFAI:AC-0001-0317-03
  it("is an error at the title in verify, and comments and bodies are not read", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      testFile,
      [
        'import { describe, it } from "vitest";',
        'describe("client sign-in", () => {',
        '  it("signs a customer in", () => {',
        "    // client",
        '    const who = "client";',
        "  });",
        "});",
        "",
      ].join("\n"),
    );
    const verify = await findings("verify", "QFAI-STORY-022");
    expect(verify.map((item) => [item.file, item.loc?.line, item.refs])).toEqual([
      [testFile, 2, ["client", "customer"]],
    ]);
    expect(await findings("sdd", "QFAI-STORY-022")).toEqual([]);
  });
});

describe("sharing the glossary read across checks", () => {
  it.each(["verify", "full"] as const)("reads the glossary once per %s run", async (profile) => {
    await put(
      storyFile,
      "# US-0001-0001: Sign in\n\n## User Story\nThe client and subscriber sign in.\n",
    );
    await put(testFile, 'it("client and subscriber sign in", () => {});\n');
    await put(glossaryFile, glossary([customer]));
    const readGlossary = vi.mocked(glossaryTerms.readGlossary);
    const { readGlossary: readFromDisk } = await vi.importActual<typeof glossaryTerms>(
      "../../src/core/validators/glossaryTerms.js",
    );
    readGlossary.mockClear();
    readGlossary.mockImplementationOnce(async (...args) => {
      const snapshot = await readFromDisk(...args);
      await put(glossaryFile, glossary([["customer", "A person who buys.", "subscriber", ""]]));
      return snapshot;
    });

    const issues = await findings(profile, "QFAI-STORY-022");
    expect(issues.map(({ file }) => file).sort()).toEqual([storyFile, testFile]);
    expect(issues.map(({ refs }) => refs)).toEqual([
      ["client", "customer"],
      ["client", "customer"],
    ]);
    expect(readGlossary).toHaveBeenCalledTimes(1);

    const refreshedIssues = await findings(profile, "QFAI-STORY-022");
    expect(refreshedIssues.map(({ file }) => file).sort()).toEqual([storyFile, testFile]);
    expect(refreshedIssues.map(({ refs }) => refs)).toEqual([
      ["subscriber", "customer"],
      ["subscriber", "customer"],
    ]);
    expect(readGlossary).toHaveBeenCalledTimes(2);
  });
});

describe("the context of a glossary row", () => {
  // QFAI:EX-0001-0317-06
  // QFAI:AC-0001-0317-04
  it("is an error when the contexts table does not declare it", async () => {
    await put(
      glossaryFile,
      glossary(
        [
          ["order", "A request to pay.", "", "Billing"],
          ["order", "A parcel to send.", "", "Shipping"],
          ["parcel", "A box.", "", ""],
        ],
        [["Billing", "Charging for orders."]],
      ),
    );
    const found = await findings("sdd", "QFAI-STORY-023");
    expect(found.map((item) => [item.file, item.refs, item.severity])).toEqual([
      [glossaryFile, ["order", "Shipping"], "error"],
    ]);
  });
});

describe("what the story-tree check leaves alone", () => {
  // QFAI:EX-0001-0317-07
  it("skips deliberation records, code spans and a word inside a glossary term", async () => {
    await signInTree();
    await put(
      glossaryFile,
      glossary([
        customer,
        ["account holder", "A person with an account.", "", ""],
        ["user", "x", "account", ""],
      ]),
    );
    await put(`${specs}/records/20261127000000-names.md`, "# Record\n\nWe rejected client.\n");
    await put(
      storyFile,
      "# US-0001-0001: Sign in\n\n## User Story\nThe `client` flag. The account holder signs.\n",
    );
    await put(contractFile, "# CLI-0001: Sign in\n\nNothing here.\n");
    expect(await findings("sdd", "QFAI-STORY-022", [], `${specs}/records`)).toEqual([]);
  });

  // QFAI:EX-0001-0317-08
  it("runs in sdd, verify and full only", async () => {
    await signInTree();
    const profiles: ValidationProfile[] = [
      "discussion",
      "sdd",
      "prototyping",
      "saas-package",
      "atdd",
      "tdd",
      "drift",
      "verify",
      "full",
    ];
    const raised: string[] = [];
    for (const profile of profiles) {
      if ((await findings(profile, "QFAI-STORY-022")).length > 0) raised.push(profile);
    }
    expect(raised).toEqual(["sdd", "verify", "full"]);
  });
});

describe("test titles the check does not read", () => {
  // QFAI:EX-0001-0317-09
  it("reads a modified call, and leaves each tables and other languages alone", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      'it.only("client a", () => {});\nit.each([1])("client %s", () => {});\n',
    );
    await put("tests/a_test.py", "def test_client():\n    pass\n");
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 1]]);
  });
});

describe("the scope and the edges of the check", () => {
  // QFAI:EX-0001-0317-10
  it("raises neither code under --flow for a flow that holds none of the documents", async () => {
    await signInTree();
    await put(
      `${specs}/02_business-flow/business-flow-0002/business-flow.md`,
      "# BF-0002: Other\n",
    );
    await put(testFile, 'describe("client sign-in", () => {});\n');
    await put(
      glossaryFile,
      glossary([customer, ["order", "A request.", "", "Shipping"]], [["Billing", "Charging."]]),
    );
    expect(await findings("verify", "QFAI-STORY-022")).not.toEqual([]);
    expect(await findings("verify", "QFAI-STORY-023")).not.toEqual([]);
    const scoped = { flowIds: ["BF-0002"] };
    expect(await findings("verify", "QFAI-STORY-022", [], undefined, scoped)).toEqual([]);
    expect(await findings("verify", "QFAI-STORY-023", [], undefined, scoped)).toEqual([]);
  });

  // QFAI:EX-0001-0317-11
  it("finds a phrase across a line break at its first line, and a word in both lists raises both", async () => {
    await signInTree();
    await put(
      contractFile,
      "# CLI-0001: Sign in\n\nAn account\nholder may sign in.\n<!-- client -->\n",
    );
    const synonyms = await findings("sdd", "QFAI-STORY-022", ["client"]);
    expect(
      synonyms
        .map((item) => [item.file, item.loc?.line, item.refs?.[0]])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      [storyFile, 4, "client"],
      [contractFile, 3, "account holder"],
    ]);
    const stale = await findings("sdd", "QFAI-STORY-016", ["client"]);
    expect(stale.map((item) => item.file)).toContain(storyFile);
  });

  it("leaves a failed test scan to the obligations pass instead of throwing", async () => {
    await put(glossaryFile, glossary([customer]));
    const scanFailures = await findings("verify", "QFAI-SCAN-002", [], undefined, {
      testFileGlobs: ["tests/\u0000/*.test.ts"],
    });
    expect(scanFailures.length).toBeGreaterThan(0);
  });
});

describe("a rejected word that holds a glossary term", () => {
  // QFAI:EX-0001-0317-12
  it("is still reported, while the term alone is not", async () => {
    await put(glossaryFile, glossary([["user", "A person who signs in.", "end user", ""]]));
    await put(
      storyFile,
      "# US-0001-0001: Sign in\n\n## User Story\nThe end user signs in. A user leaves.\n",
    );
    const found = await findings("sdd", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line, item.refs])).toEqual([
      [storyFile, 4, ["end user", "user"]],
    ]);
  });
});

describe("what the review found the check misread", () => {
  // QFAI:EX-0001-0317-13
  it("masks a double-backtick code span that holds a single backtick", async () => {
    await signInTree();
    await put(
      storyFile,
      "# US-0001-0001: Sign in\n\n## User Story\nThe ``client `flag` setting`` stays.\n",
    );
    await put(contractFile, "# CLI-0001: Sign in\n\nNothing here.\n");
    expect(await findings("sdd", "QFAI-STORY-022")).toEqual([]);
  });

  // QFAI:EX-0001-0317-14
  it("reads a title literal past a leading comment, decodes escapes, and leaves an expression alone", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      [
        'it("client".replace("client", "customer"), () => {});',
        'it(/* title */ "client a", () => {});',
        'it("clien\\u0074 b", () => {});',
        "",
      ].join("\n"),
    );
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([
      ["tests/a.test.ts", 2],
      ["tests/a.test.ts", 3],
    ]);
  });
});

describe("a helper named like a test call", () => {
  // QFAI:EX-0001-0317-15
  it("is not read inside a test body, while a nested describe title still is", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      [
        'describe("sign-in", () => {',
        '  it("signs in", () => {',
        "    const test = (name: string) => name;",
        '    test("client");',
        "  });",
        '  describe("client area", () => {});',
        "});",
        "",
      ].join("\n"),
    );
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 6]]);
  });
});

describe("a title the check cannot read", () => {
  // QFAI:EX-0001-0317-16
  it("is skipped, and the titles after it are still checked", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      ['it("bad \\u{110000} client", () => {});', 'it("client b", () => {});', ""].join("\n"),
    );
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 2]]);
  });
});

describe("a Playwright describe block", () => {
  // QFAI:EX-0001-0317-17
  it("is not a test body, so the titles inside it are still read", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      [
        'test.describe("sign-in", () => {',
        '  test("client signs in", async () => {});',
        "});",
        'test.describe.serial("area", () => {',
        '  test("client area", async () => {});',
        "});",
        "",
      ].join("\n"),
    );
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([
      ["tests/a.test.ts", 2],
      ["tests/a.test.ts", 5],
    ]);
  });
});

describe("titles across an unclosed call or a line continuation", () => {
  // QFAI:EX-0001-0317-18
  it("reads titles after a call that never closes", async () => {
    await put(glossaryFile, glossary([customer]));
    await put("tests/a.test.ts", ['it("x", () => {', 'it("client b", () => {});', ""].join("\n"));
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 2]]);
  });

  // QFAI:EX-0001-0317-19
  it("joins a title split by a line continuation", async () => {
    await put(glossaryFile, glossary([customer]));
    await put("tests/a.test.ts", ['it("cli\\', 'ent signs in", () => {});', ""].join("\n"));
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 1]]);
  });
});

describe("placeholders, link targets and each bodies", () => {
  // QFAI:EX-0001-0317-20
  it("reads no Avoid entry that holds no letter or digit", async () => {
    await put(glossaryFile, glossary([["customer", "A person who buys.", "-, —, n/a", ""]]));
    await put(storyFile, "# US-0001-0001: Sign in\n\n## User Story\nA - B — C n/a.\n");
    const found = await findings("sdd", "QFAI-STORY-022");
    expect(found.map((item) => item.refs?.[0])).toEqual(["n/a"]);
  });

  // QFAI:EX-0001-0317-21
  it("reads literal link notation and skips only actual Markdown link destinations", async () => {
    await put(glossaryFile, glossary([customer, ["marker", "A sample marker.", "z", ""]]));
    await put(
      storyFile,
      [
        "\uFEFF# US-0001-0001: Sign in",
        "",
        "## User Story",
        "See [the guide](../client/a.md).",
        "A literal ](client) notation.",
        "See [the guide](../assets/(draft)/client.md).",
        "An escaped opening bracket \\[guide](client).",
        "An escaped closing bracket [guide\\](client).",
        "An invalid destination [guide](path client).",
        "See [the",
        "guide](client.md).",
        "See [guide](<docs/\\>client.md>).",
        "",
        "Literal [guide",
        " ",
        "](client).",
        "",
        "| Heading | Other |",
        "| --- | --- |",
        "| [guide | ](client) |",
        "| See [guide](client.md) | Good |",
        "",
        "See [the guide](",
        "/client.md",
        '    "client title")',
        "The client stays in the next sentence.",
        "See [the short link](./z).",
        "Read z in the body.",
        "",
      ].join("\r\n"),
    );
    const found = await findings("sdd", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([
      [storyFile, 5],
      [storyFile, 7],
      [storyFile, 8],
      [storyFile, 9],
      [storyFile, 16],
      [storyFile, 20],
      [storyFile, 25],
      [storyFile, 26],
      [storyFile, 28],
    ]);
  });

  // QFAI:EX-0001-0317-22
  it("reads a plain template-literal title and leaves one holding a substitution", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      ["it(`client a`, () => {});", "it(`client ${name}`, () => {});", ""].join("\n"),
    );
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 1]]);
  });

  // QFAI:EX-0001-0317-23
  it("still reports a document the --flow scope holds", async () => {
    await signInTree();
    await put(
      `${specs}/02_business-flow/business-flow-0001/business-flow.md`,
      "# BF-0001: Sign in\n",
    );
    const scoped = await findings("sdd", "QFAI-STORY-022", [], undefined, { flowIds: ["BF-0001"] });
    expect(scoped.map((item) => item.file)).toContain(storyFile);
  });

  // QFAI:EX-0001-0317-24
  it("skips a helper call inside an each table's test body", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      [
        'it.each([1])("row %s", () => {',
        "  const test = (name: string) => name;",
        '  test("client");',
        "});",
        'it("client after", () => {});',
        "",
      ].join("\n"),
    );
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 5]]);

    await put(
      "tests/a.test.ts",
      [
        "it.each`",
        "  a",
        "  ${1}",
        '`("row $a", () => {',
        '  test("client");',
        "});",
        'it("client after", () => {});',
        "",
      ].join("\n"),
    );
    const tagged = await findings("verify", "QFAI-STORY-022");
    expect(tagged.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 7]]);
  });

  // QFAI:EX-0001-0317-25
  it.each([
    ["CRLF", "\r\n"],
    ["CR", "\r"],
    ["U+2028", "\u2028"],
  ])("joins a title split by a continuation before %s", async (_name, separator) => {
    await put(glossaryFile, glossary([customer]));
    await put("tests/a.test.ts", `it("cli\\${separator}ent signs in", () => {});\n`);
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 1]]);
  });
});

describe("reference definitions and for tables", () => {
  // QFAI:EX-0001-0317-26
  it("does not read a reference definition's destination as prose", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      storyFile,
      [
        "# US-0001-0001: Sign in",
        "",
        "## User Story",
        "See [the guide][ref] and [the list][item].",
        "",
        "[ref]: ../client/a.md",
        "",
        "> [quoted]: ../client/b.md",
        "",
        "- [item]: ../client/c.md",
        "",
        "The client reads it.",
        "",
      ].join("\n"),
    );
    const found = await findings("sdd", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([[storyFile, 12]]);

    for (const definition of [
      "> [quoted]: ../client/b.md",
      "- [item]: ../client/c.md",
      "[a\\]b]: ../client/d.md",
    ]) {
      await put(
        storyFile,
        `# US-0001-0001: Sign in\n\n## User Story\nSee [the guide][a].\n\n${definition}\n`,
      );
      expect(await findings("sdd", "QFAI-STORY-022"), definition).toEqual([]);
    }
  });

  // QFAI:EX-0001-0317-29
  it("scans nested test titles only in a group with the exact describe modifier", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      [
        'test.describe("group", () => {',
        '  it("client grouped", () => {});',
        "});",
        'test.describe$("extension", () => {',
        '  it("client nested", () => {});',
        "});",
        'test.$describe("extension", () => {',
        '  it("client nested", () => {});',
        "});",
        'it("client outside", () => {});',
        "",
      ].join("\n"),
    );
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([
      ["tests/a.test.ts", 2],
      ["tests/a.test.ts", 10],
    ]);
  });

  // QFAI:EX-0001-0317-27
  it("skips a helper call inside an it.for or test.for body", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      [
        'it.for([1])("row %s", () => {',
        '  test("client");',
        "});",
        'test.for([1])("row %s", () => {',
        '  test("client");',
        "});",
        'it("client after", () => {});',
        "",
      ].join("\n"),
    );
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([["tests/a.test.ts", 7]]);
  });
});

describe("a modifier that only contains each, for or describe", () => {
  // QFAI:EX-0001-0317-28
  it("is no table or describe chain, so its title is read", async () => {
    await put(glossaryFile, glossary([customer]));
    await put(
      "tests/a.test.ts",
      [
        'it.each$("client a", () => {});',
        'it.$for("client b", () => {});',
        'test.describe$("client c", () => {});',
        "",
      ].join("\n"),
    );
    const found = await findings("verify", "QFAI-STORY-022");
    expect(found.map((item) => [item.file, item.loc?.line])).toEqual([
      ["tests/a.test.ts", 1],
      ["tests/a.test.ts", 2],
      ["tests/a.test.ts", 3],
    ]);
  });
});
