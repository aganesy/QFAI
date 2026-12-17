import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { SHIPPED_WORKFLOW_NAMES } from "../../src/cli/commands/init.js";
import { GRAPHIFY_PYTHON_MINIMUM } from "../../src/core/graph/prepare.js";
import { WORKFLOW_HELP } from "../../src/cli/commands/workflow.js";
import { shapeValueLiterals } from "../integration/shippedWorkflowShape.js";

// What the two READMEs state as fact. A README claim is pinned here and nowhere
// else, so an edit to either file has one test file to check. A claim that
// names a command, a flag, a path or a finding code is a fact; the wording of a
// sentence is not pinned.

const repoRoot = path.resolve(process.cwd(), "..", "..");
const READMES = [
  path.join(repoRoot, "README.md"),
  path.join(repoRoot, "packages", "qfai", "README.md"),
];

describe("README facts", () => {
  it("names package.json#packageManager as the pnpm version source", async () => {
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      expect(readme, readmePath).toContain("package.json#packageManager");
    }
  });

  it("documents every CI workflow `qfai init` installs in both READMEs", async () => {
    expect(SHIPPED_WORKFLOW_NAMES.size).toBeGreaterThan(0);
    const invocations = shapeValueLiterals();
    expect(
      invocations.length,
      "the declared shape exposes no invocation to check for",
    ).toBeGreaterThan(0);

    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const label = path.relative(repoRoot, readmePath);

      for (const name of SHIPPED_WORKFLOW_NAMES) {
        expect(readme, `${label} must name .github/workflows/${name}`).toContain(
          `.github/workflows/${name}`,
        );
      }
      // Derived, never restated. The declared shape is the one oracle for the
      // lane's subcommand / profile / threshold (the contract's DTC-5), so
      // spelling the invocation here would make this a second one — and would
      // go stale silently the day the shape changed it.
      for (const invocation of invocations) {
        expect(readme, `${label} must state the gate a shipped workflow runs`).toContain(
          invocation,
        );
      }
    }
  });

  it("states what a fresh qfai init needs before the first command", async () => {
    const manifest: unknown = JSON.parse(
      await readFile(path.join(repoRoot, "packages", "qfai", "package.json"), "utf-8"),
    );
    const engines =
      typeof manifest === "object" && manifest !== null && "engines" in manifest
        ? manifest.engines
        : undefined;
    const node =
      typeof engines === "object" && engines !== null && "node" in engines
        ? String(engines.node)
        : "";
    expect(node, "packages/qfai/package.json#engines.node").not.toBe("");

    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("## Quick start");
      expect(start, readmePath).toBeGreaterThanOrEqual(0);
      const init = readme.indexOf("npx qfai init", start);
      // Without an init command after the heading the slice would run to the
      // end of the file, and the facts below could sit anywhere.
      expect(
        init,
        `${readmePath} must show npx qfai init after the Quick start heading`,
      ).toBeGreaterThan(start);
      const quickStart = readme.slice(start, init);
      for (const fact of [
        `Node.js version matching \`${node}\``,
        `Python ${GRAPHIFY_PYTHON_MINIMUM} or later`,
        "`uv`",
        "npm registry",
        "PyPI",
      ]) {
        expect(quickStart, `${readmePath} must state ${fact} before the first init`).toContain(
          fact,
        );
      }
      // Each runtime is named with the installer init uses for it: Graphify
      // through Python and uv, CodeGraph through npm under the running Node.js.
      const items = quickStart.split(/\n- /).map((item) => item.replace(/\s+/g, " "));
      const uvItem = items.find((item) => item.includes("`uv`"));
      expect(uvItem, `${readmePath} must list Python and uv`).toBeDefined();
      expect(uvItem, `${readmePath}: uv installs Graphify`).toContain("installs Graphify");
      expect(uvItem, `${readmePath}: uv does not install CodeGraph`).not.toContain("CodeGraph");
      const npmItem = items.find((item) => item.includes("installs CodeGraph"));
      expect(npmItem, `${readmePath} must say how init installs CodeGraph`).toBeDefined();
      expect(npmItem, `${readmePath}: npm installs CodeGraph`).toContain("npm");
      expect(npmItem, `${readmePath}: uv does not install CodeGraph`).not.toContain("`uv`");
    }
  });

  it("states the upgrade procedure in both READMEs", async () => {
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("### Keeping QFAI itself up to date");
      expect(start, readmePath).toBeGreaterThanOrEqual(0);
      const section = readme.slice(start, readme.indexOf("\n## ", start));
      expect(section, readmePath).toContain("To upgrade by hand:");
      expect(section, readmePath).toContain("npx qfai init --force");
      expect(section, readmePath).toContain("npx qfai doctor");
      expect(section, readmePath).toContain("npx qfai validate");
      expect(section, readmePath).toContain("`init --force` does not touch the workflows");
      expect(section, readmePath).toContain("workflow.acceptedDrift");
      expect(section, readmePath).toContain("with the digest doctor prints");
      expect(section, readmePath).toContain("https://github.com/aganesy/QFAI/releases");
    }
  });

  // QFAI:EX-0001-0313-07
  it("tells every checkout to reinstall after pulling a qfai upgrade", async () => {
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("### Keeping QFAI itself up to date");
      const section = readme.slice(start, readme.indexOf("\n## ", start)).replace(/\s+/g, " ");
      expect(section, readmePath).toContain(
        "every other checkout and worktree of the project runs its install once it pulls the change, for example `npm ci`",
      );
    }
  });

  it("keeps npm README onboarding consistent", async () => {
    const readmePath = path.join(repoRoot, "packages", "qfai", "README.md");
    const readme = await readFile(readmePath, "utf-8");
    const sanitized = readme.replace(/https?:\/\/\S+/g, "");

    expect(readme).toContain("npx qfai init");
    expect(readme).toContain("npx qfai validate");
    expect(readme).toContain("npx qfai report");
    expect(readme).toContain("npx qfai doctor");
    expect(readme).toContain("validate.json");
    expect(readme).toContain("report.json");
    expect(readme).toContain("doctor.json");
    expect(sanitized).not.toContain("docs/schema");
    expect(sanitized).not.toContain("docs/examples");
  });

  it("documents every qfai init flag in both READMEs", async () => {
    const readmes = await Promise.all(READMES.map((readmePath) => readFile(readmePath, "utf-8")));

    // Backticked tokens only: prose mentions such as `npx qfai init --force`
    // do not count as documenting the flag. `--dir <path>` is documented with
    // its value placeholder inside the same span, so a trailing space closes
    // the token just as a backtick does.
    const documentsFlag = (readme: string, flag: string): boolean =>
      readme.includes(`\`${flag}\``) || readme.includes(`\`${flag} `);

    // SSOT drift guard: the documented set is DERIVED from the actual flag
    // registration, not hand-maintained. `main.ts` decides which parsed
    // options `runInit` receives, and `args.ts` decides which `--flag`
    // writes each of those options — so a new init flag added to the parser
    // and wired into `runInit` fails this test until both READMEs list it,
    // whether or not the CLI ever prints guidance mentioning it.
    const mainSource = await readFile(
      path.join(repoRoot, "packages", "qfai", "src", "cli", "main.ts"),
      "utf-8",
    );
    const argsSource = await readFile(
      path.join(repoRoot, "packages", "qfai", "src", "cli", "lib", "args.ts"),
      "utf-8",
    );

    // 1. Which ParsedArgs options does the `init` command consume?
    const initCase = /case "init":([\s\S]*?)\breturn;/.exec(mainSource);
    expect(initCase, 'main.ts must keep a `case "init":` dispatch block').not.toBeNull();
    const initOptionKeys = collectOptionKeys(initCase?.[1] ?? "");
    expect(initOptionKeys.size).toBeGreaterThan(0);

    // 1b. `qfai init --help` never reaches the switch: main.ts answers the
    //     common help flags in the guard above the dispatch, so scanning only
    //     `case "init":` would let both READMEs drop `--help` / `-h` while the
    //     test name still promises "every qfai init flag". Derive that guard's
    //     options too — they apply to every command, `init` included. Only
    //     `run()` up to its `dispatch(` call is the guard: a helper declared
    //     between `run()` and the switch, such as the stale-install gate that
    //     reads `options.reportRunValidate` for `report`, does not apply to
    //     `init` and must not pull its flags into this set.
    const runStart = mainSource.indexOf("export async function run(");
    const dispatchCall = mainSource.indexOf("await dispatch(command, options)", runStart);
    expect(runStart, "main.ts must keep an exported `run()`").toBeGreaterThanOrEqual(0);
    expect(
      dispatchCall,
      "`run()` must keep its `await dispatch(command, options)` call",
    ).toBeGreaterThan(runStart);
    const preDispatch = mainSource.slice(runStart, dispatchCall);
    const commonOptionKeys = collectOptionKeys(preDispatch);

    // 1c. Options the PARSER folds into an init option after the switch.
    //     `main.ts`'s `case "init":` hands `runInit` its `dir` and never names
    //     `options.root`, so an alias args.ts resolves on its own —
    //     `options.dir = options.root` under a `command === "init"` guard — is
    //     invisible to a derivation that reads main.ts alone. `--root` then
    //     decides where `qfai init` writes while this test, whose name promises
    //     "every qfai init flag", still calls it undocumented.
    for (const key of collectInitAliasSources(argsSource, initOptionKeys)) {
      initOptionKeys.add(key);
    }

    // 2. Which flag writes each of those options in the parser? Short aliases
    //    (`-h`) and fall-through label groups (`case "--help": case "-h":`)
    //    both count, so the help flags resolve to a real registration.
    const flagsByOption = mapCliFlagsToOptions(argsSource);

    // 3. Every flag that can set an init option must be documented in both
    //    READMEs. An init option with no flag at all means the derivation
    //    broke and is failed rather than skipped.
    const expectDocumented = (flag: string, why: string): void => {
      for (const readme of readmes) {
        expect(
          documentsFlag(readme, flag),
          `README must document the init flag ${flag} (${why})`,
        ).toBe(true);
      }
    };
    for (const key of initOptionKeys) {
      const flags = flagsByOption.get(key);
      expect(flags, `args.ts must register a --flag that sets options.${key}`).toBeDefined();
      expect((flags?.size ?? 0) > 0).toBe(true);
      for (const flag of flags ?? []) {
        expectDocumented(flag, `sets options.${key}`);
      }
    }

    // 3b. The pre-dispatch guard also reads parser-internal state that no flag
    //     writes (`options.invalidExitCode`), so only the flag-backed keys are
    //     required here — and at least one must survive, or the derivation rotted.
    const commonFlags = new Set<string>();
    for (const key of commonOptionKeys) {
      for (const flag of flagsByOption.get(key) ?? []) {
        commonFlags.add(flag);
      }
    }
    expect(
      commonFlags.size,
      "main.ts's pre-dispatch guard must resolve to at least one registered flag",
    ).toBeGreaterThan(0);
    for (const flag of commonFlags) {
      expectDocumented(flag, "handled before the init dispatch");
    }
  });

  // npm stops at the root's `workspace:` dependency before the `preinstall`
  // guard runs, so the guard's message is yarn's refusal, not npm's.
  it("names npm's own error for a Git install and gives the preinstall guard to yarn", async () => {
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("> **Do not install from the GitHub repository.**");
      expect(start, readmePath).toBeGreaterThanOrEqual(0);
      const note = readme
        .slice(start, readme.indexOf("\n\n", start))
        .replace(/^> ?/gm, "")
        .replace(/\s+/g, " ");
      expect(note, readmePath).toContain("`EUNSUPPORTEDPROTOCOL`");
      expect(note, readmePath).toContain("`workspace:`");
      expect(note, readmePath).toMatch(/yarn refuses it [^.]*`preinstall` guard/);
      expect(note, readmePath).not.toMatch(/npm and yarn refuse/i);
    }
  });

  // The skipped-test check is a program an adopter copies, so it is run here
  // rather than read: against a stand-in runner that writes a report from a
  // fixture, the way Jest and Vitest write theirs.
  describe("the skipped-test check an adopter copies", () => {
    const FAKE_RUNNER = [
      'import { existsSync, readFileSync, writeFileSync } from "node:fs";',
      'import path from "node:path";',
      'if (existsSync("fixture.json")) {',
      '  const files = JSON.parse(readFileSync("fixture.json", "utf8"));',
      "  const testResults = files.map((file) => ({",
      "    name: path.join(process.cwd(), file.name),",
      "    assertionResults: file.tests,",
      "  }));",
      '  writeFileSync("test-report.json", JSON.stringify({ testResults }));',
      "}",
      "process.exit(Number(process.argv[2] ?? 0));",
    ].join("\n");
    const ORDERS = "tests/orders.test.ts";
    const allowedSkip = { fullName: "orders refunds a cancelled order", status: "skipped" };
    const passing = { fullName: "orders creates an order", status: "passed" };

    async function runCheck(
      readmePath: string,
      fixture: unknown,
      staleReport: unknown,
      runnerExitCode = 0,
    ): Promise<{ status: number | null; stderr: string }> {
      const readme = await readFile(readmePath, "utf-8");
      const anchor = readme.search(/save this script as `scripts\/check-skipped-tests\.mjs`/i);
      expect(anchor, readmePath).toBeGreaterThanOrEqual(0);
      const program = /```js\r?\n([\s\S]*?)```/.exec(readme.slice(anchor))?.[1];
      expect(program, readmePath).toBeDefined();

      const dir = await mkdtemp(path.join(tmpdir(), "qfai-skip-check-"));
      try {
        await mkdir(path.join(dir, "scripts"));
        await writeFile(path.join(dir, "scripts", "check-skipped-tests.mjs"), program ?? "");
        await writeFile(path.join(dir, "fake-runner.mjs"), FAKE_RUNNER);
        await writeFile(
          path.join(dir, "allowed-skips.json"),
          JSON.stringify({ [ORDERS]: [allowedSkip.fullName] }),
        );
        if (fixture !== undefined) {
          await writeFile(path.join(dir, "fixture.json"), JSON.stringify(fixture));
        }
        if (staleReport !== undefined) {
          await writeFile(path.join(dir, "test-report.json"), JSON.stringify(staleReport));
        }
        const run = spawnSync(
          process.execPath,
          [
            path.join("scripts", "check-skipped-tests.mjs"),
            "node",
            "fake-runner.mjs",
            String(runnerExitCode),
          ],
          { cwd: dir, encoding: "utf-8" },
        );
        return { status: run.status, stderr: run.stderr };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }

    it.each(READMES)("passes a skip the allowlist names (%s)", async (readmePath) => {
      const result = await runCheck(
        readmePath,
        [{ name: ORDERS, tests: [passing, allowedSkip] }],
        undefined,
      );
      expect(result.stderr).not.toContain("did not run");
      expect(result.status).toBe(0);
    });

    it.each(READMES)(
      "fails when the test command fails, though its report has no unlisted skip (%s)",
      async (readmePath) => {
        const result = await runCheck(
          readmePath,
          [{ name: ORDERS, tests: [passing, allowedSkip] }],
          undefined,
          3,
        );
        expect(result.stderr).not.toContain("did not run");
        expect(result.status).toBe(1);
      },
    );

    it.each(READMES)(
      "fails a skip the allowlist does not name, in a file that has an allowed one (%s)",
      async (readmePath) => {
        const unlisted = { fullName: "orders charges a card", status: "skipped" };
        const result = await runCheck(
          readmePath,
          [{ name: ORDERS, tests: [unlisted, passing] }],
          undefined,
        );
        expect(result.stderr).toContain(`${ORDERS}: "orders charges a card"`);
        expect(result.status).toBe(1);
      },
    );

    it.each(READMES)(
      "fails when this run wrote no report, even with one left from an earlier run (%s)",
      async (readmePath) => {
        const stale = {
          testResults: [{ name: ORDERS, assertionResults: [passing] }],
        };
        const result = await runCheck(readmePath, undefined, stale);
        expect(result.stderr).toContain("test-report.json");
        expect(result.status).toBe(1);
      },
    );
  });

  // The allow entries match the command a session types, never the package it resolves to.
  it("scopes the launcher permission to the command, not to a verified package", async () => {
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("It also adds `permissions.allow` entries");
      expect(start, readmePath).toBeGreaterThanOrEqual(0);
      const paragraph = readme.slice(start, readme.indexOf("\n\n", start)).replace(/\s+/g, " ");
      expect(paragraph, readmePath).toContain("match the command text");
      expect(paragraph, readmePath).toContain("`node_modules/.bin/qfai`");
      expect(paragraph, readmePath).toContain("npm registry");
      expect(paragraph, readmePath).toContain(
        "`yarn qfai` runs a `qfai` script of `package.json` before a binary of that name",
      );
      expect(paragraph, readmePath).toContain("`yarn exec qfai` runs the first `qfai` on `PATH`");
      expect(paragraph, readmePath).toContain("a global `qfai` without asking");
      expect(paragraph, readmePath).not.toContain("trust the launcher the project installs");
    }
  });

  // pnpm 11 turned strictDepBuilds on by default, so an unreviewed build script
  // fails the install instead of printing a warning.
  it("says pnpm 11 stops on mdschema's install script and names both ways forward", async () => {
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("### The install script of `@jackchuka/mdschema`");
      expect(start, readmePath).toBeGreaterThanOrEqual(0);
      const section = readme.slice(start, readme.indexOf("\n## ", start));
      const prose = section.replace(/\s+/g, " ");
      expect(prose, readmePath).toContain("pnpm 11 or later");
      expect(prose, readmePath).toContain("`strictDepBuilds`");
      expect(prose, readmePath).toContain("exit with an error");
      expect(section, readmePath).toContain("pnpm approve-builds");
      expect(section, readmePath).toContain('allowBuilds:\n  "@jackchuka/mdschema": false');
    }
  });

  it("tells an upgrade to read the notes of every version it skips", async () => {
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("### Keeping QFAI itself up to date");
      const section = readme.slice(start, readme.indexOf("\n## ", start)).replace(/\s+/g, " ");
      expect(section, readmePath).toContain(
        "Delete the files listed as retired in the release notes of every version after the one you had installed, up to and including the new one",
      );
    }
  });

  it("documents every form of qfai workflow plan the help prints", async () => {
    // The flags come from the help text, so a new form fails here until both READMEs list it.
    const flags = new Set(WORKFLOW_HELP.match(/--[a-z]+/g) ?? []);
    expect([...flags].sort()).toEqual(["--in", "--order", "--route"]);
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("- `npx qfai workflow plan`");
      expect(start, readmePath).toBeGreaterThanOrEqual(0);
      const entry = readme.slice(start, readme.indexOf("\n- `npx qfai", start + 1));
      for (const flag of flags) {
        expect(entry, `${readmePath} must document ${flag}`).toContain(`\`${flag}`);
      }
      expect(entry, readmePath).toContain("`--route <route> --in <path>`");
    }
  });

  it("lists every user-invoked shipped skill with how to invoke it", async () => {
    const skillRoot = path.join(
      repoRoot,
      "packages",
      "qfai",
      "assets",
      "init",
      ".qfai",
      "assistant",
      "skill",
    );
    const userInvoked: string[] = [];
    for (const entry of await readdir(skillRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skill = await readFile(path.join(skillRoot, entry.name, "SKILL.md"), "utf-8").catch(
        () => "",
      );
      if (/^disable-model-invocation:\s*true\s*$/m.test(skill)) userInvoked.push(entry.name);
    }
    expect(
      userInvoked,
      "no shipped skill is user-invoked, so this check measures nothing",
    ).toContain("qfai-grill");
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      for (const name of userInvoked) {
        expect(readme, `${readmePath} must list ${name}`).toContain(`- **${name}**:`);
        expect(readme, `${readmePath} must show how to type ${name}`).toContain(`\`/${name} `);
      }
    }
  });

  it("lists every shipped skill in the skill set", async () => {
    const skillRoot = path.join(
      repoRoot,
      "packages",
      "qfai",
      "assets",
      "init",
      ".qfai",
      "assistant",
      "skill",
    );
    const shipped: string[] = [];
    for (const entry of await readdir(skillRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skill = await readFile(path.join(skillRoot, entry.name, "SKILL.md"), "utf-8").catch(
        () => "",
      );
      if (skill !== "") shipped.push(entry.name);
    }
    // A skill that is only started by a stage, or only by name, is still one a
    // reader looks for in the README.
    expect(shipped, "the shipped skill directory holds no skill").toEqual(
      expect.arrayContaining(["qfai-run", "qfai-grilling", "web-research"]),
    );
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("### Minimal custom skill set");
      expect(start, `${readmePath} has no skill set section`).toBeGreaterThanOrEqual(0);
      const section = readme.slice(start, readme.indexOf("\n#", start + 1));
      for (const name of shipped) {
        expect(section, `${readmePath} must list ${name}`).toContain(`- **${name}**:`);
      }
    }
  });

  it("documents qfai db-drift, its configuration and the engine the project installs", async () => {
    const manifest: unknown = JSON.parse(
      await readFile(path.join(repoRoot, "packages", "qfai", "package.json"), "utf-8"),
    );
    const dependencies =
      typeof manifest === "object" && manifest !== null && "dependencies" in manifest
        ? manifest.dependencies
        : undefined;
    expect(typeof dependencies, "packages/qfai/package.json#dependencies").toBe("object");
    // The README tells the project to install the engine, which holds only while qfai does not.
    const shipped =
      typeof dependencies === "object" && dependencies !== null ? Object.keys(dependencies) : [];
    expect(shipped).not.toContain("@electric-sql/pglite");
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      const start = readme.indexOf("- `npx qfai db-drift`");
      expect(start, readmePath).toBeGreaterThanOrEqual(0);
      const entry = readme.slice(start, readme.indexOf("\n- `npx qfai", start + 1));
      for (const fact of [
        "`paths.migrationsDir`",
        "`npm i -D @electric-sql/pglite`",
        "`npx qfai db-drift --format json --out .qfai/report/db-drift.json`",
        "`only-in-contracts`",
        "`only-in-migrations`",
        "`differs`",
        '"out-of-scope"',
        "`--fail-on never`",
      ]) {
        expect(entry, `${readmePath} must state ${fact}`).toContain(fact);
      }
    }
  });

  it("names the prototype directory", async () => {
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      expect(readme, readmePath).toContain(".qfai/prototype/");
    }
  });

  it("says a question, an investigation or an operation gets no plan, as the shipped skill does", async () => {
    const skill = await readFile(
      path.join(
        repoRoot,
        "packages",
        "qfai",
        "assets",
        "init",
        ".qfai",
        "assistant",
        "skill",
        "qfai-run",
        "SKILL.md",
      ),
      "utf-8",
    );
    expect(skill).toContain("gets no plan");
    for (const readmePath of READMES) {
      const readme = await readFile(readmePath, "utf-8");
      expect(readme, readmePath).toContain("gets no plan");
      expect(readme.replace(/\s+/g, " "), readmePath).toContain(
        "a request that changes tracked files and names no skill goes to `qfai-run` before any edit",
      );
    }
  });
});

/** Every `options.<key>` the given slice of CLI source touches. */
function collectOptionKeys(source: string): Set<string> {
  const keys = new Set<string>();
  for (const match of source.matchAll(/options\.([A-Za-z][A-Za-z0-9]*)/g)) {
    const key = match[1];
    if (key !== undefined) {
      keys.add(key);
    }
  }
  return keys;
}

/** A token `args.ts` can register as a CLI flag: `--long` or a `-s` alias. */
const CLI_FLAG_TOKEN = /^-{1,2}[A-Za-z][A-Za-z0-9-]*$/;

/**
 * Flag alias sets `args.ts` declares as named constants, e.g.
 * `const HELP_FLAGS: ReadonlySet<string> = new Set(["--help", "-h"])`.
 *
 * The parser tests these with `.has(...)` where it once carried switch labels,
 * so a derivation that reads only `case` labels resolves no flag at all for
 * the options such a guard writes.
 */
function collectFlagAliasSets(argsSource: string): Map<string, string[]> {
  const sets = new Map<string, string[]>();
  for (const declaration of argsSource.matchAll(
    /\bconst\s+([A-Za-z_][A-Za-z0-9_]*)\b[^=\n]*=\s*new Set\(\s*\[([^\]]*)\]/g,
  )) {
    const name = declaration[1];
    const literals = declaration[2];
    if (name === undefined || literals === undefined) {
      continue;
    }
    const flags = [...literals.matchAll(/"([^"]+)"/g)]
      .map((literal) => literal[1])
      .filter((flag): flag is string => flag !== undefined && CLI_FLAG_TOKEN.test(flag));
    if (flags.length > 0) {
      sets.set(name, flags);
    }
  }
  return sets;
}

/** Net brace balance a single line contributes. */
function braceBalance(line: string): number {
  return (line.match(/\{/g)?.length ?? 0) - (line.match(/\}/g)?.length ?? 0);
}

/**
 * The option keys the parser copies INTO an init option under a
 * `command === "init"` guard — i.e. the sources of init's own aliases.
 *
 * `collectOptionKeys` reads `main.ts`, which is only half the derivation:
 * `args.ts` resolves `--root` into `options.dir` for `init` before `main.ts`
 * ever sees it, so the flag that decides where `qfai init` writes never
 * appears in the `case "init":` block. Following the assignment is what keeps
 * "every qfai init flag" true of aliases as well as of direct registrations.
 *
 * Restricted to assignments whose TARGET is already a known init option, so an
 * unrelated `command === "init"` guard cannot widen the documented set.
 */
function collectInitAliasSources(
  argsSource: string,
  initOptionKeys: ReadonlySet<string>,
): Set<string> {
  const sources = new Set<string>();
  for (const guard of argsSource.matchAll(
    /if\s*\(\s*command === "init"[\s\S]*?\)\s*\{([\s\S]*?)\n\s*\}/g,
  )) {
    for (const assignment of (guard[1] ?? "").matchAll(
      /options\.([A-Za-z][A-Za-z0-9]*)\s*=\s*options\.([A-Za-z][A-Za-z0-9]*)/g,
    )) {
      const target = assignment[1];
      const source = assignment[2];
      if (target !== undefined && source !== undefined && initOptionKeys.has(target)) {
        sources.add(source);
      }
    }
  }
  return sources;
}

/**
 * Map `options.<key>` -> the CLI flags that write it, read straight out of
 * `args.ts`. Two registration shapes count, because the parser uses both:
 * consecutive `case` labels sharing the body they fall through into
 * (`case "--help": case "-h":`), and a named alias set tested in a guard
 * (`if (arg !== undefined && HELP_FLAGS.has(arg)) {`). Short aliases are kept
 * in both, so a flag is only missing here when the parser really does not
 * register it.
 */
function mapCliFlagsToOptions(argsSource: string): Map<string, Set<string>> {
  const flagsByOption = new Map<string, Set<string>>();
  const aliasSets = collectFlagAliasSets(argsSource);
  let pendingFlags: string[] = [];
  let sawBody = false;
  // The alias set an enclosing guard is matching, and the depth at which its
  // block closes. Attribution is scoped to that block so a set cannot leak
  // onto the assignments that follow it.
  let guardFlags: readonly string[] = [];
  let guardDepth = 0;

  const record = (line: string, flags: readonly string[]): void => {
    if (flags.length === 0) {
      return;
    }
    for (const assignment of line.matchAll(/options\.([A-Za-z][A-Za-z0-9]*)\s*=[^=]/g)) {
      const key = assignment[1];
      if (key === undefined) {
        continue;
      }
      const bucket = flagsByOption.get(key) ?? new Set<string>();
      for (const flag of flags) {
        bucket.add(flag);
      }
      flagsByOption.set(key, bucket);
    }
  };

  for (const line of argsSource.split("\n")) {
    if (guardFlags.length > 0) {
      record(line, guardFlags);
      guardDepth += braceBalance(line);
      if (guardDepth <= 0) {
        guardFlags = [];
      }
      continue;
    }
    // A single-line `if (... NAME.has(token)) {` guard over a known alias set.
    // Requiring the brace on the same line keeps the scan off `.has(...)` uses
    // that are not guards at all, such as the positional-token predicate.
    const guard =
      /^\s*(?:\}\s*else\s+)?if\s*\(.*\b([A-Za-z_][A-Za-z0-9_]*)\.has\(.*\)\s*\{\s*$/.exec(line);
    const guarded = guard === null ? undefined : aliasSets.get(guard[1] ?? "");
    if (guarded !== undefined) {
      guardFlags = guarded;
      guardDepth = 1;
      continue;
    }
    // A label line, with or without the block brace prettier keeps on it.
    const label = /^\s*(?:case "([^"]*)"|default)\s*:\s*\{?\s*$/.exec(line);
    if (label !== null) {
      if (sawBody) {
        pendingFlags = [];
        sawBody = false;
      }
      const flag = label[1];
      if (flag !== undefined && CLI_FLAG_TOKEN.test(flag)) {
        pendingFlags.push(flag);
      }
      continue;
    }
    if (line.trim().length === 0) {
      continue;
    }
    sawBody = true;
    record(line, pendingFlags);
  }

  return flagsByOption;
}
