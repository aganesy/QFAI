/**
 * Warnings the UI research register supports.
 *
 * `prototyping-grill` and the specification stage write `.qfai/catalog/ui-research.yaml`, and a
 * later prototype run reuses an entry instead of researching its subject again. A project with no
 * register is asked nothing. A register a later run cannot rely on is a warning: one that does not
 * have the register's shape, a finding citing a source the register does not hold, and a source
 * missing its location, its date or the version of the package it records. Whether a source's
 * version still matches the installed one is judged by the run that reads the entry, not here.
 */

import path from "node:path";

import { parse } from "yaml";

import { readCatalogArtifact } from "../uiux/componentCatalog.js";
import type { Issue } from "../types.js";
import { issue } from "./utils.js";

export const UI_RESEARCH_REGISTER_PATH = path.join(".qfai", "catalog", "ui-research.yaml");

const RULE = "uiux.uiResearchRegister";
const FILE = UI_RESEARCH_REGISTER_PATH.split(path.sep).join("/");
const SOURCE_ID = /^SRC-\d{4}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ACTIONS: ReadonlySet<string> = new Set(["adopt", "reject", "defer"]);
const SOURCE_TYPES: ReadonlySet<string> = new Set(["external", "primary", "secondary"]);
const DATE_FIELDS: ReadonlySet<string> = new Set(["published", "observed"]);

type Source = Readonly<Record<string, unknown>> & { readonly id: string };
type Finding = { readonly source_ids: readonly string[] };
type Entry = { readonly subject: string; readonly findings: readonly Finding[] };
type Register = { readonly sources: readonly Source[]; readonly entries: readonly Entry[] };

export async function validateUiResearchRegister(root: string): Promise<Issue[]> {
  const read = await readCatalogArtifact(root, UI_RESEARCH_REGISTER_PATH);
  if (read.state === "absent") return [];
  if (read.state === "unreadable") {
    return [
      shapeFinding(
        `could not be read: ${read.reason.replace(/\.$/u, "")}`,
        "Fix the reported path or permission problem so the register can be read.",
      ),
    ];
  }
  let parsed: unknown;
  try {
    parsed = parse(read.text);
  } catch {
    return [shapeFinding("does not parse as YAML")];
  }
  const shaped = registerShape(parsed);
  if (typeof shaped === "string") return [shapeFinding(shaped)];
  return [...unresolvedCitations(shaped), ...incompleteSources(shaped)];
}

const SHAPE_ACTION =
  "Give the register the shape the prototyping contract states: `sources` and `entries` lists, each source with an `SRC-NNNN` id and a title, each entry with a unique subject and findings.";

function shapeFinding(problem: string, action: string = SHAPE_ACTION): Issue {
  return issue(
    "QFAI-URES-001",
    `The UI research register ${problem}.`,
    "warning",
    FILE,
    RULE,
    undefined,
    "canonical",
    action,
  );
}

/** The register, or the first part that breaks its shape. */
function registerShape(parsed: unknown): Register | string {
  if (!isRecord(parsed)) return "is not a mapping";
  const { sources, entries } = parsed;
  if (!Array.isArray(sources)) return "has no `sources` list";
  if (!Array.isArray(entries)) return "has no `entries` list";
  const ids = new Set<string>();
  const checkedSources: Source[] = [];
  for (const [index, source] of sources.entries()) {
    const problem = sourceProblem(source, ids);
    if (problem !== null) return `source ${index + 1} ${problem}`;
    if (isRecord(source) && typeof source.id === "string") {
      checkedSources.push({ ...source, id: source.id });
    }
  }
  const subjects = new Set<string>();
  const checkedEntries: Entry[] = [];
  for (const [index, entry] of entries.entries()) {
    const shaped = entryShape(entry, subjects);
    if (typeof shaped === "string") return `entry ${index + 1} ${shaped}`;
    checkedEntries.push(shaped);
  }
  return { sources: checkedSources, entries: checkedEntries };
}

function sourceProblem(source: unknown, ids: Set<string>): string | null {
  if (!isRecord(source)) return "is not a mapping";
  if (typeof source.id !== "string" || !SOURCE_ID.test(source.id)) {
    return "has no `id` of the form `SRC-NNNN`";
  }
  if (ids.has(source.id)) return `repeats the id \`${source.id}\``;
  ids.add(source.id);
  if (typeof source.title !== "string") return `(\`${source.id}\`) has no string \`title\``;
  if (
    source.type !== undefined &&
    !(typeof source.type === "string" && SOURCE_TYPES.has(source.type))
  ) {
    return `(\`${source.id}\`) has a \`type\` other than external, primary or secondary`;
  }
  return null;
}

function entryShape(entry: unknown, subjects: Set<string>): Entry | string {
  if (!isRecord(entry)) return "is not a mapping";
  const { subject, findings } = entry;
  if (typeof subject !== "string" || subject.trim() === "") return "has no `subject`";
  if (subjects.has(subject)) return `repeats the subject \`${subject}\``;
  subjects.add(subject);
  if (!Array.isArray(findings) || findings.length === 0) {
    return `(\`${subject}\`) has no non-empty \`findings\` list`;
  }
  const checked: Finding[] = [];
  for (const [index, finding] of findings.entries()) {
    const shaped = findingShape(finding);
    if (typeof shaped === "string") return `(\`${subject}\`) finding ${index + 1} ${shaped}`;
    checked.push(shaped);
  }
  return { subject, findings: checked };
}

function findingShape(finding: unknown): Finding | string {
  if (!isRecord(finding)) return "is not a mapping";
  if (typeof finding.finding !== "string") return "has no string `finding`";
  if (typeof finding.reason !== "string") return "has no string `reason`";
  const ids = finding.source_ids;
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === "string")) {
    return "has no non-empty `source_ids` list of strings";
  }
  if (typeof finding.action !== "string" || !ACTIONS.has(finding.action)) {
    return "has an `action` other than adopt, reject or defer";
  }
  return { source_ids: ids.filter((id): id is string => typeof id === "string") };
}

function unresolvedCitations(register: Register): Issue[] {
  const known = new Set(register.sources.map((source) => source.id));
  const issues: Issue[] = [];
  for (const entry of register.entries) {
    for (const finding of entry.findings) {
      for (const id of finding.source_ids) {
        if (known.has(id)) continue;
        issues.push(
          issue(
            "QFAI-URES-002",
            `The UI research register entry \`${entry.subject}\` cites \`${id}\`, which its \`sources\` do not hold.`,
            "warning",
            FILE,
            RULE,
            undefined,
            "canonical",
            "Add the source the finding rests on to `sources`, or cite the one it was recorded under.",
          ),
        );
      }
    }
  }
  return issues;
}

function incompleteSources(register: Register): Issue[] {
  const issues: Issue[] = [];
  for (const source of register.sources) {
    const located: readonly string[] =
      source.type === "primary" || source.type === "secondary"
        ? ["locator", "observed"]
        : ["url", "published"];
    const required = presentField(source.package, false) ? [...located, "version"] : located;
    for (const field of required) {
      if (presentField(source[field], DATE_FIELDS.has(field))) continue;
      issues.push(
        issue(
          "QFAI-URES-003",
          `The UI research register source \`${source.id}\` has no \`${field}\` written as a string.`,
          "warning",
          FILE,
          RULE,
          undefined,
          "canonical",
          "Record where the source is and when it is from: `url` and `published` for a published page, `locator` and `observed` for primary or secondary evidence, each date as YYYY-MM-DD, and the `version` of a `package` it records, each a quoted string where YAML would read a number.",
        ),
      );
    }
  }
  return issues;
}

function presentField(value: unknown, isDate: boolean): boolean {
  if (typeof value !== "string" || value.trim() === "") return false;
  return !isDate || DATE.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
