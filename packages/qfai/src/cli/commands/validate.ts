import path from "node:path";

import type { ConfigLoadResult, FailOn, OutputFormat } from "../../core/config.js";
import { loadConfig } from "../../core/config.js";
import { normalizeValidationResult } from "../../core/normalize.js";
import { isStoryTreeId } from "../../core/storyTree/ids.js";
import { buildCiProfileIssue } from "../../core/phasePolicy.js";
import { toRelativePath } from "../../core/paths.js";
import { ATTESTATION_MISSING_CODE, HANDOFF_SCHEMA_CODE } from "../../core/saasPackage/profile.js";
import { saasPackageSkippedGateFamilies } from "../../core/saasPackage/skippedGates.js";
import type {
  Issue,
  ValidationProfile,
  ValidationFamilyTimings,
  ValidationResult,
  ValidationTimings,
} from "../../core/types.js";
import { isValidationProfile, VALIDATION_PROFILES } from "../../core/validationProfiles.js";
import {
  PACKAGE_SELF_GOVERNANCE_FAMILIES,
  unevaluatedPackageSelfGovernanceFamilies,
} from "../../core/validators/packageSelfGovernance.js";
import {
  type RunLogResultStatus,
  writeReportFiles,
  writeValidateRunLog,
} from "../../core/runLog.js";
import { DERIVED_DECLARATION_FORM } from "../../core/validators/contractConsistency.js";
import {
  DESIGN_AUDIT_CODE_PREFIX,
  designAuditFindingsShownPerCode,
} from "../../core/validators/designAudit.js";
import { type ValidationOptions, validateProject } from "../../core/validate.js";
import { resolveToolPackageDir, resolveToolVersion } from "../../core/version.js";
import { resolveFailOn, shouldFail, strictSupersededBy } from "../lib/failOn.js";
import {
  buildIncompleteRunIssue,
  incompleteRunResult,
  isIncompleteRunResult,
} from "../lib/warnings.js";

export type ValidateOptions = {
  root: string;
  strict: boolean;
  failOn?: FailOn;
  format?: OutputFormat;
  profile?: ValidationProfile;
  platform?: string;
  /** Restrict a story-tree run to the named business flows (`--flow`, repeatable). */
  flowIds?: readonly string[];
  /** Print the time each finding family took (`--timings`) and write it to `validate.json#familyTimings`. */
  timings?: boolean;
  /**
   * Override the tool version this run reports as its own.
   *
   * It reaches the provenance line and the result of a run that could not
   * complete. Operational callers leave it undefined; production reads
   * `packages/qfai/package.json#version`.
   */
  toolVersionOverride?: string;
};

export async function runValidate(options: ValidateOptions): Promise<number> {
  const startedAt = new Date();
  const format = options.format ?? "text";
  if (format === "text") {
    emitStartedLine(options.profile ?? "full");
  }
  const root = path.resolve(options.root);
  const configResult = await loadConfig(root);
  const normalized = await validateProjectOrIncomplete(
    root,
    configResult,
    {
      ...(options.profile ? { profile: options.profile } : {}),
      ...(options.platform ? { platform: options.platform } : {}),
      ...(options.flowIds && options.flowIds.length > 0 ? { flowIds: options.flowIds } : {}),
      ...(options.timings ? { familyTimings: true } : {}),
    },
    "validate",
    options.toolVersionOverride,
  );
  // Test callers override; production reads the same package.json#version the
  // rest of the toolchain uses (so the source-of-truth is single).
  const effectiveToolVersion = options.toolVersionOverride ?? (await resolveToolVersion());
  await emitProvenance(effectiveToolVersion);
  const configuredValidateJsonPath = configResult.config.output.validateJsonPath;
  const scopedFlowIds = options.flowIds ?? [];

  const failOn = resolveFailOn(options, configResult.config.validation.failOn);
  // No special case for an incomplete run. `QFAI-SCAN-002` is an `error`, so
  // `counts.error` is non-zero and `shouldFail` already fails the run under
  // every `--fail-on` but `never` — which is the one exception a caller asked
  // for explicitly, and there the finding is still in the output and in
  // `validate.json`.
  //
  // A second guard such as `runIncomplete || …` here would be unreachable,
  // because the severity is what decides. The invariant it would protect — that
  // this finding stays an `error` — is pinned in `validateRunIncomplete.test.ts`,
  // which is where it can fail.
  if (strictSupersededBy(options)) {
    emitStrictSupersededNotice(failOn);
  }
  const willFail = shouldFail(normalized, failOn);
  // Whether the run finished is decided before the threshold is consulted:
  // `--fail-on never` sets the exit code, and an unfinished run it lets exit 0
  // is still no pass in the run log, the GitHub summary or the text output.
  const status: RunLogResultStatus = isIncompleteRunResult(normalized)
    ? "incomplete"
    : willFail
      ? "fail"
      : "pass";

  // A `--flow` run is one worker's view of one slice, so it writes its own
  // report rather than the shared one. Resolve it BEFORE the GitHub summary:
  // pointed at the shared `validate.json`, that summary would name a file this
  // run never wrote — either missing, or a stale repo-wide report from another
  // run — and the findings dropped by the annotation cap would be unreachable.
  const resultPaths = validationResultPaths(
    configuredValidateJsonPath,
    scopedFlowIds,
    normalized.profile ?? options.profile,
  );

  // A scope that failed with `QFAI-FLOW-005` writes nothing, so it never
  // replaces the file a healthy run of a similar scope would write.
  const writeResult = async (): Promise<void> => {
    if (resultPaths !== null && !normalized.issues.some((item) => item.code === "QFAI-FLOW-005")) {
      await emitJson(normalized, root, resultPaths.write);
    }
  };

  // The result files are written before any verdict is printed, so a run that
  // could not save them never announces a pass or points at a file it did not
  // write; the write failure then stops the command and exits 1. They are also
  // written before the run log, so the run log records such a run as failed
  // rather than as the pass its findings alone would make it.
  if (format === "text") {
    emitText(normalized, failOn, designAuditFindingsShownPerCode(configResult.config));
  }
  // Kept, not thrown here: the run log is still written, and under `text`
  // `run-log:` still ends the output before the failure reaches stderr.
  const writeFailure = await writeResult().then(
    () => null,
    (error: unknown) => ({ error }),
  );
  const runLog = await writeValidateRunLog({
    root,
    config: configResult.config,
    result: normalized,
    startedAt,
    command: "/qfai-validate",
    status: writeFailure !== null && status === "pass" ? "fail" : status,
    failOn,
  });
  const runLogPath = toRelativePath(root, runLog.reportDir);
  if (format === "text") {
    if (writeFailure === null && status === "pass") {
      const elapsedMs = Date.now() - startedAt.getTime();
      process.stdout.write(`${formatPassSummary(normalized, failOn, elapsedMs)}\n`);
    }
    process.stdout.write(`${formatRunLogLine(runLogPath)}\n`);
  }
  if (writeFailure !== null) {
    throw writeFailure.error;
  }
  if (format === "github") {
    const jsonPath = resolveJsonPath(root, resultPaths?.write[0] ?? configuredValidateJsonPath);
    emitGitHubOutput(normalized, root, jsonPath, {
      failOn,
      status,
      runLogPath,
    });
  }

  return willFail ? 1 : 0;
}

/**
 * Run the validators and finish their result with {@link finishValidationResult},
 * or return the incomplete-run verdict when either step rejects. `validate` and
 * `report --run-validate` both run validation through here, so a run that could
 * not finish writes the same verdict from either command.
 *
 * The finishing step is inside the boundary too: it reads the filesystem for the
 * coverage notice, and a fault there escaped both commands the way a validator
 * fault once did. When the validators had already failed, their verdict is kept,
 * since it names the first fault.
 *
 * Wrapped, because an unhandled rejection here would leave the operator with
 * one stderr line and no verdict — no `counts:`, no `run-log:`, no
 * `validate.json`, and under `report` the clean result of an earlier run left
 * in place — and a caller that keeps only the end of the output, as an agent
 * often does, would see that line alone. Enumerating the `stat` sites that can
 * raise reduces the ways in; this is what answers when the next one appears.
 *
 * `unknown`, deliberately not narrowed to a filesystem error: the point is a
 * verdict for anything unexpected, and a narrowed catch would put the next
 * unclassified failure back on the path this exists to close.
 */
export async function validateProjectOrIncomplete(
  root: string,
  configResult: ConfigLoadResult,
  options: ValidationOptions,
  command: "validate" | "report",
  toolVersionOverride?: string,
): Promise<ValidationResult> {
  const incompleteFor = async (error: unknown): Promise<ValidationResult> => {
    const incomplete = incompleteRunResult(
      toolVersionOverride ?? (await resolveToolVersion()),
      buildIncompleteRunIssue(error, command),
      options.profile,
    );
    // A flow-scoped run still writes its scoped file, so it records the flows
    // it was asked for: `qfai report --flow` must reach the failure it holds
    // rather than refuse the file as a repository-wide result.
    return options.flowIds && options.flowIds.length > 0
      ? { ...incomplete, flowIds: [...new Set(options.flowIds)].sort() }
      : incomplete;
  };
  const validated = await validateProject(root, configResult, options).catch(incompleteFor);
  try {
    return await finishValidationResult(root, validated, options.profile);
  } catch (error: unknown) {
    return normalizeValidationResult(
      root,
      isIncompleteRunResult(validated) ? validated : await incompleteFor(error),
    );
  }
}

/**
 * Where a validation result of one scope and profile is written, and where a
 * reader asking for that scope and profile finds it. `validate` and `report`
 * both resolve through here, so the two never disagree on a file name.
 *
 * - Repository-wide: written to the always-latest path and to its
 *   profile-suffixed sibling; a reader that names a profile reads the
 *   suffixed file, any other reader the always-latest one.
 * - `--flow`: one file per flow set, whatever the profile. A scoped result
 *   in the shared files would let parallel Slice workers race on them,
 *   leaving the last finisher's single flow looking like a repo-wide PASS.
 *   The profile is not in the name, so a reader checks the profile the
 *   result records.
 *
 * `null` when the flow scope is not writable (see `scopedReportPath`).
 */
export function validationResultPaths(
  configured: string,
  flowIds: readonly string[],
  profile: ValidationProfile | undefined,
): { read: string; write: string[] } | null {
  if (flowIds.length > 0) {
    const scoped = scopedReportPath(configured, flowIds);
    return scoped === null ? null : { read: scoped, write: [scoped] };
  }
  const suffixed = profileSuffixedReportPath(configured, profile ?? "full");
  return { read: profile ? suffixed : configured, write: [configured, suffixed] };
}

/**
 * Report path for a `--flow`-scoped run: `<dir>/<base>.flow-0003+0004.json`,
 * or `null` when the scope is not writable.
 *
 * Derived from the configured path so a custom `output.validateJsonPath` still
 * lands next to its siblings, and deterministic in the spec ids so re-running
 * the same worker overwrites only its own file.
 *
 * `null` when ANY value is unnormalizable. Two reasons, both load-bearing:
 * raw user input must never reach a filename (`--flow x/../../../outside`
 * escapes the report directory once `path.resolve` runs); and dropping the bad
 * value would make `--flow BF-0003 --flow nope` — a run that fails with
 * `QFAI-FLOW-005` — write the SAME file as a healthy `--flow BF-0003`, so
 * whichever finished last decided whether that slice looked like a PASS. The
 * run's exit code, stdout and run-log still carry the failure.
 */
export function scopedReportPath(
  configuredPath: string,
  flowIds: readonly string[],
): string | null {
  const normalizedIds: string[] = [];
  for (const id of flowIds) {
    const normalizedId = isStoryTreeId(id, "BF") ? id.slice(3) : null;
    if (normalizedId === null) {
      return null;
    }
    normalizedIds.push(normalizedId);
  }
  if (normalizedIds.length === 0) {
    return null;
  }
  const normalized = configuredPath.replace(/\\/g, "/");
  const slash = normalized.lastIndexOf("/");
  const dir = slash === -1 ? "" : normalized.slice(0, slash + 1);
  const base = slash === -1 ? normalized : normalized.slice(slash + 1);
  const dot = base.lastIndexOf(".");
  const stem = dot === -1 ? base : base.slice(0, dot);
  const ext = dot === -1 ? "" : base.slice(dot);
  const suffix = Array.from(new Set(normalizedIds)).sort().join("+");
  return `${dir}${stem}.flow-${suffix}${ext}`;
}

/**
 * Compute the `.qfai/report/validate-<profile>.json` path that mirrors
 * the configured always-latest path. Splits at the basename so a custom
 * `validateJsonPath` of `.qfai/output/foo.json` still produces
 * `.qfai/output/foo-<profile>.json` — keeps backward compatibility with
 * non-default configurations.
 *
 */
export function profileSuffixedReportPath(configured: string, profile: string): string {
  const dir = path.posix.dirname(configured.replace(/\\/g, "/"));
  const base = path.posix.basename(configured.replace(/\\/g, "/"));
  const ext = path.posix.extname(base);
  const stem = ext.length > 0 ? base.slice(0, -ext.length) : base;
  return path.posix.join(dir, `${stem}-${profile}${ext}`);
}

/** Finding families grouped by the validators the current profiles run. */
export const GATE_GROUP_FAMILIES = {
  hygiene: ["QFAI-HYG-*"],
  "skills-integrity": ["QFAI-SKILLS-*"],
  "assistant-assets": ["QFAI-ASSETS-*"],
  "instruction-audit": ["QFAI-INSTR-*"],
  "diagram-budget": ["QFAI-FLOW-006"],
  "deliberation-record": ["QFAI-DELIB-001"],
  "story-structure": [
    "QFAI-STORY-001",
    "QFAI-STORY-002",
    "QFAI-STORY-003",
    "QFAI-STORY-004",
    "QFAI-STORY-005",
    "QFAI-STORY-011",
    "QFAI-STORY-012",
    "QFAI-STORY-013",
    "QFAI-STORY-015",
    "QFAI-STORY-016",
    "QFAI-STORY-020",
    "QFAI-STORY-021",
    "QFAI-STORY-022",
    "QFAI-STORY-023",
    "QFAI-SPACK-102",
  ],
  "story-contract-index": ["QFAI-CONTRACT-034"],
  "document-schema": ["QFAI-DOCSCHEMA-*"],
  "story-test-obligations": [
    "QFAI-STORY-006",
    "QFAI-STORY-007",
    "QFAI-STORY-008",
    "QFAI-STORY-009",
  ],
  "story-test-scan": ["QFAI-SCAN-002"],
  sdd: ["QFAI-AUTOPILOT-*", "QFAI-ASSISTANT-001", "QFAI-SKILLDOC-001", "QFAI-ASSISTANT-002"],
  "reviewer-gate-sdd": ["QFAI-POLICY-*"],
  contracts: [
    "QFAI-CONTRACT-000",
    "QFAI-CONTRACT-010",
    "QFAI-CONTRACT-011",
    "QFAI-CONTRACT-012",
    "QFAI-CONTRACT-013",
    "QFAI-CONTRACT-014",
    "QFAI-CONTRACT-015",
    "QFAI-CONTRACT-020",
    "QFAI-CONTRACT-036",
    "QFAI-CONTRACT-037",
    "QFAI-CONTRACT-038",
    "QFAI-CONTRACT-040",
    "QFAI-CONTRACT-041",
    "QFAI-CONTRACT-051",
    "QFAI-CONTRACT-052",
    "QFAI-CONTRACT-053",
    "QFAI-CONTRACT-054",
    "QFAI-CONTRACT-055",
    "QFAI-CONTRACT-056",
    "QFAI-DB-*",
  ],
  "ui-screen-entries": ["QFAI-CONTRACT-042"],
  "contract-parse": ["QFAI-CONTRACT-021"],
  "design-contract-readiness": ["QFAI-DCON-030", "QFAI-DCON-034"],
  "root-design-md-parse": ["QFAI-DCON-033"],
  "package-self-governance": PACKAGE_SELF_GOVERNANCE_FAMILIES,
  prototyping: [
    "QFAI-DT-*",
    "QFAI-MOCK-*",
    "QFAI-FLOW-001",
    "QFAI-FLOW-002",
    "QFAI-FLOW-004",
    "QFAI-CONSISTENCY-*",
    "QFAI-AGENT-*",
    "QFAI-AUD-*",
    "QFAI-PLATFORM-*",
    "QFAI-CFG-LINK-*",
    "QFAI-UITEXT-*",
    "QFAI-COMP-*",
    "QFAI-DCAT-*",
    "QFAI-URES-*",
    "QFAI-LEGACY-*",
  ],
  "prototyping-skill": ["QFAI-PROTOSKILL-*"],
  "accessibility-layer": ["QFAI-AXE-*"],
  "test-stubs": ["QFAI-TEST-*"],
  drift: ["QFAI-DRIFT-*", "QFAI-STORY-010"],
  "saas-package-profile": [ATTESTATION_MISSING_CODE, HANDOFF_SCHEMA_CODE],
} as const satisfies Record<string, readonly string[]>;

type GateGroup = keyof typeof GATE_GROUP_FAMILIES;
const ALL_GATE_GROUPS = Object.keys(GATE_GROUP_FAMILIES) as GateGroup[];

const STAGE_ONLY_GATE_GROUPS: Partial<Record<GateGroup, ValidationProfile>> = {
  drift: "drift",
  "saas-package-profile": "saas-package",
};

function stageOwnerOf(group: GateGroup): ValidationProfile | undefined {
  return Object.prototype.hasOwnProperty.call(STAGE_ONLY_GATE_GROUPS, group)
    ? STAGE_ONLY_GATE_GROUPS[group]
    : undefined;
}

const FULL_GATE_GROUPS: readonly GateGroup[] = ALL_GATE_GROUPS.filter(
  (group) => stageOwnerOf(group) === undefined,
);

const PROTOTYPING_GATE_GROUPS: readonly GateGroup[] = [
  "prototyping",
  "ui-screen-entries",
  "contract-parse",
  "design-contract-readiness",
  "root-design-md-parse",
];

const PROFILE_GATE_GROUPS: Record<ValidationProfile, readonly GateGroup[]> = {
  full: FULL_GATE_GROUPS,
  verify: FULL_GATE_GROUPS,
  discussion: ["deliberation-record", "root-design-md-parse"],
  sdd: [
    "story-structure",
    "diagram-budget",
    "document-schema",
    "deliberation-record",
    "story-contract-index",
    "design-contract-readiness",
    "sdd",
    "reviewer-gate-sdd",
    "contracts",
    "ui-screen-entries",
    "contract-parse",
    "package-self-governance",
  ],
  prototyping: PROTOTYPING_GATE_GROUPS,
  atdd: ["story-test-obligations", "story-test-scan", "test-stubs"],
  tdd: [
    "story-test-obligations",
    "story-test-scan",
    "test-stubs",
    "drift",
    "contracts",
    "ui-screen-entries",
    "contract-parse",
  ],
  "saas-package": [...PROTOTYPING_GATE_GROUPS, "saas-package-profile"],
  drift: ["drift", "story-test-scan"],
};

/**
 * The profiles that leave no gate a full scan covers unevaluated: the profiles whose
 * `QFAI-PROFILE-001` notice never calls them partial. `FULL_SCAN_PROFILES` in
 * `core/phasePolicy.ts` names them in `QFAI-VALIDATE-017`, and a test keeps the two equal.
 */
export function fullScanProfiles(): ValidationProfile[] {
  return VALIDATION_PROFILES.filter(
    (profile) => unevaluatedGates(profile, []).fullCovered.length === 0,
  );
}

/** Families a profile does not evaluate, split by where the reader must go. */
type UnevaluatedGates = {
  /** Deduped, order-preserving families a `full` scan would have covered. */
  readonly fullCovered: readonly string[];
  /** Families only one stage's own profile ever runs, with that profile. */
  readonly stageOnly: readonly { readonly family: string; readonly profile: ValidationProfile }[];
  /**
   * Families the profile DOES wire in, whose own detectors cannot fire because
   * their inputs are absent from this tree.
   *
   * A third axis rather than part of `fullCovered`, because the remedy that
   * list carries — "run the full profile" — does not apply: a full scan wires
   * the same detectors and its inputs are just as absent, so sending the reader
   * there is advice that cannot be followed. It is also why they must survive
   * the `fullCovered.length === 0` case: `full` and `verify` reach it, and
   * dropped there, the notice would say a full run had evaluated every gate it
   * covers while two of its detectors had structurally not run.
   */
  readonly preconditionGated: readonly string[];
};

/**
 * The groups a profile does not run, split by where the reader must go.
 *
 * `unevaluatedSelfGovernance` carries the self-governance codes whose own
 * inputs are absent, so those detectors cannot fire whatever the project does
 * and their codes are reported even though the profile wires them in. It is
 * per code, not per group: the two detectors read different files, and a tree
 * carrying one detector's inputs but not the other's would otherwise drop both
 * from the notice while one of them had structurally not run. They are their
 * own axis, `preconditionGated`: no profile owns them the way a stage-only
 * group is owned, so there is no `--profile` to send the reader to, and a full
 * scan is not the remedy either because it wires the same detectors.
 */
function unevaluatedGates(
  profile: string,
  unevaluatedSelfGovernance: readonly string[],
): UnevaluatedGates {
  if (!isValidationProfile(profile)) {
    return { fullCovered: [], stageOnly: [], preconditionGated: [] };
  }
  const evaluated = new Set<GateGroup>(PROFILE_GATE_GROUPS[profile]);
  const fullCovered: string[] = [];
  const stageOnly: { family: string; profile: ValidationProfile }[] = [];
  // Reported on every profile that wires the group in, `full` and `verify`
  // included: the codes describe THIS tree, not this profile's composition.
  const preconditionGated = evaluated.has("package-self-governance")
    ? [...new Set(unevaluatedSelfGovernance)]
    : [];
  const pushFullCovered = (family: string): void => {
    if (!fullCovered.includes(family)) fullCovered.push(family);
  };
  for (const group of ALL_GATE_GROUPS) {
    if (evaluated.has(group)) continue;
    const owner = stageOwnerOf(group);
    for (const family of GATE_GROUP_FAMILIES[group]) {
      // A stage-only gate is not reachable from `full`, so pointing the reader
      // at a full scan for it would be advice that cannot be followed.
      if (owner === undefined) {
        pushFullCovered(family);
      } else if (!stageOnly.some((entry) => entry.family === family)) {
        stageOnly.push({ family, profile: owner });
      }
    }
  }
  if (fullCovered.length === 0) {
    // A profile that runs every group a full scan covers is not partial, and
    // this is the partial-profile list — appending anything here would put
    // "full is a partial profile" into the artifact. The other two axes are
    // reported either way, which is the point: `full` reaches this branch, and
    // a precondition-gated detector that could not fire is a fact about the
    // tree that its notice still has to carry.
    return { fullCovered, stageOnly, preconditionGated };
  }
  if (profile === "saas-package") {
    // Keep the skip-set SSOT wired in: a gate added to
    // `SAAS_PACKAGE_SKIPPED_GATES` must reach the notice even if it belongs to
    // a group the profile otherwise runs. Every skipped family belongs to a
    // group `full` runs, so a full scan is the accurate remedy for all of them.
    for (const family of saasPackageSkippedGateFamilies()) pushFullCovered(family);
  }
  return { fullCovered, stageOnly, preconditionGated };
}

/**
 * Notice describing what a run did NOT evaluate.
 *
 * A PASS on a partial profile is not layered coverage, and every profile
 * writes the shared always-latest `validate.json` — so the omission has to be
 * visible in the artifact, not only in the operator's head.
 *
 * `full` / `verify` get their own wording rather than silence: they evaluate
 * every gate a full scan covers, but three groups are stage-only, and a run
 * that says nothing at all reads as complete coverage of every gate in the
 * tool.
 *
 * All of that describes what the requested profile *would* evaluate, which is
 * only what it did evaluate when its validators actually ran.
 * `runProfileValidators` returns the integration-surface findings alone when a
 * path those validators walk cannot be walked, so the group table describes
 * nothing that happened: `profileValidatorsRan === false` gets its own wording
 * rather than a coverage claim printed next to the `QFAI-LINK-001` that
 * contradicts it.
 */
function buildPartialProfileNotice(
  profile: string | undefined,
  profileValidatorsRan: boolean,
  unevaluatedSelfGovernance: readonly string[],
): Issue | null {
  // `core/validate.ts` resolves `options.profile ?? "full"` before this runs,
  // so the only caller always supplies one; this is the parser-rejection path.
  if (!profile) {
    return null;
  }
  if (!profileValidatorsRan) {
    return profileNotice(
      `profile="${profile}" evaluated NO hard gate in this run. The integration-surface ` +
        "inspection found a path this profile's own validators walk that cannot be walked, so " +
        "the run stopped before any of them ran and reported only that damage " +
        "(`QFAI-LINK-001`). Repair the path it names and re-run: neither these findings nor " +
        "their absence says anything about this profile's gates.",
    );
  }
  // There is no "blocked" branch any more: a narrow profile in CI runs its own
  // validators, so the ordinary partial-profile wording is accurate.
  const { fullCovered, stageOnly, preconditionGated } = unevaluatedGates(
    profile,
    unevaluatedSelfGovernance,
  );
  if (fullCovered.length === 0 && stageOnly.length === 0 && preconditionGated.length === 0) {
    return null;
  }
  // A stage-only gate is unreachable from a full scan, so it is named with the
  // profile that does run it instead of being folded into the "run full" list.
  // Sending the reader to `--fail-on error` for one of them would repeat the
  // advice that produced the false PASS.
  const stageOnlySentence =
    stageOnly.length === 0
      ? ""
      : ` Stage-ownership gates no full scan runs: ${stageOnly
          .map((entry) => `${entry.family} (\`--profile ${entry.profile}\`)`)
          .join(", ")}.`;
  // A precondition-gated detector is wired in and still did not run, so the
  // remedy is neither a wider profile nor another one: its inputs are absent.
  // Naming it in its own sentence is what keeps "evaluated every gate a full
  // scan covers" from reading as coverage it does not have.
  const preconditionSentence =
    preconditionGated.length === 0
      ? ""
      : ` Wired in but not evaluable in this tree, because their own inputs are absent: ` +
        `${preconditionGated.join(", ")}.`;
  const message =
    fullCovered.length === 0
      ? `profile="${profile}" evaluated every gate a full scan covers.` +
        stageOnlySentence +
        preconditionSentence
      : `profile="${profile}" is a partial profile. Hard gates NOT evaluated in this run: ` +
        `${fullCovered.join(", ")}. A PASS here is not full-scan coverage — run ` +
        "`qfai validate --fail-on error` (full profile) before declaring completion." +
        stageOnlySentence +
        preconditionSentence;
  return profileNotice(message);
}

/** The `QFAI-PROFILE-001` envelope every coverage wording above shares. */
function profileNotice(message: string): Issue {
  return {
    code: "QFAI-PROFILE-001",
    severity: "info",
    category: "canonical",
    message,
    rule: "validate.partialProfileCoverage",
  };
}

/**
 * The post-processing every command that runs validation applies to the raw
 * result, so `validate` and `report --run-validate` write the same findings
 * for the same options.
 *
 * - The CI narrow-profile finding is appended to a real run, not substituted
 *   for one. Replacing the run made every stage gate that names a narrow
 *   profile unreachable in CI.
 * - The `QFAI-PROFILE-001` coverage notice, naming what the run did not
 *   evaluate, is appended last, after waiver processing, so no waiver can
 *   suppress it.
 */
async function finishValidationResult(
  root: string,
  validated: ValidationResult,
  profile: ValidationProfile | undefined,
): Promise<ValidationResult> {
  const ciProfileIssue = buildCiProfileIssue(profile);
  const normalized = normalizeValidationResult(
    root,
    ciProfileIssue ? appendIssue(validated, ciProfileIssue) : validated,
  );
  // `!== false` rather than a truth test: a result that carries no claim (one
  // not produced by `validateProject`) keeps the ordinary per-profile wording.
  const partialProfileNotice = normalized.issues.some((item) => item.code === "QFAI-LAYOUT-001")
    ? null
    : buildPartialProfileNotice(
        normalized.profile,
        normalized.profileValidatorsRan !== false,
        await unevaluatedPackageSelfGovernanceFamilies(root),
      );
  return partialProfileNotice ? appendIssue(normalized, partialProfileNotice) : normalized;
}

/**
 * Append one finding to a result and keep `counts` in step, so no caller
 * hands the gate a stale severity tally.
 */
function appendIssue(result: ValidationResult, added: Issue): ValidationResult {
  return {
    ...result,
    issues: [...result.issues, added],
    counts: recountIssues(result.counts, added),
  };
}

function recountIssues(
  counts: ValidationResult["counts"],
  added: Issue,
): ValidationResult["counts"] {
  if (added.suppressed) return counts;
  return {
    info: counts.info + (added.severity === "info" ? 1 : 0),
    warning: counts.warning + (added.severity === "warning" ? 1 : 0),
    error: counts.error + (added.severity === "error" ? 1 : 0),
  };
}

function emitStrictSupersededNotice(failOn: FailOn): void {
  process.stderr.write(
    `qfai validate: --strict is superseded by --fail-on ${failOn} (effective failOn=${failOn})\n`,
  );
}

/** The most issues of one code that `--format text` prints before it counts the rest. */
const TEXT_ISSUES_PER_GROUP = 5;

interface TextIssueGroup {
  head: Issue;
  items: Issue[];
}

/**
 * Issues grouped by code, severity and suppression state, ordered error,
 * warning, then info. Groups of the same severity keep first-appearance order,
 * and their items keep input order.
 */
function groupIssues(issues: readonly Issue[]): TextIssueGroup[] {
  const groups = new Map<string, TextIssueGroup>();
  for (const item of issues) {
    const key = `${item.severity}|${item.code}|${item.suppressed === true}`;
    const group = groups.get(key);
    if (group) {
      group.items.push(item);
    } else {
      groups.set(key, { head: item, items: [item] });
    }
  }
  const severityRank: Record<Issue["severity"], number> = { error: 0, warning: 1, info: 2 };
  return [...groups.values()].sort(
    (left, right) => severityRank[left.head.severity] - severityRank[right.head.severity],
  );
}

/**
 * One issue as its text lines. The message, the path and the refs come from the repository, so
 * they are printed as log data: the path and refs stay on the issue's line, and every further
 * line of the message starts with `MESSAGE_CONTINUATION`.
 */
function formatTextIssueLine(item: Issue): string {
  const location = item.file ? ` (${escapePlainLine(item.file)})` : "";
  const refs =
    item.refs && item.refs.length > 0 ? ` refs=${item.refs.map(escapePlainLine).join(",")}` : "";
  const suppressed = item.suppressed ? " suppressed=true" : "";
  const [first = "", ...rest] = plainLines(item.message);
  const message = [first, ...rest.map((line) => `${MESSAGE_CONTINUATION}${line}`)].join("\n");
  return `[${item.severity}] ${item.code} ${message}${location}${refs}${suppressed}`;
}

/**
 * The distinct `fix` values a text group prints, in first-appearance order. A
 * severity that fails the run prints every issue's fix, the generic fallback
 * included; a warning below the threshold prints only the actions its issues
 * carry, so the terminal still says how to clear it; info prints none.
 */
function textGroupFixes(head: Issue, shown: readonly Issue[], failOn: FailOn): Set<string> {
  if (shouldEmitIssueDetail(head, failOn)) {
    return new Set(shown.map(resolveIssueFix));
  }
  if (head.severity !== "warning") {
    return new Set();
  }
  const known = shown.map((item) => item.suggested_action ?? ISSUE_FIX_BY_CODE[item.code]);
  return new Set(known.filter((fix): fix is string => fix !== undefined));
}

/**
 * Renders the default `--format text` output.
 *
 * The emitted line grammar is the validate contract's text output grammar;
 * both must be changed together. A design audit group prints
 * `designAuditShownPerCode` issues in place of five.
 */
export function emitText(
  result: ValidationResult,
  failOn: FailOn,
  designAuditShownPerCode = TEXT_ISSUES_PER_GROUP,
): void {
  for (const group of groupIssues(result.issues)) {
    const limit = group.head.code.startsWith(DESIGN_AUDIT_CODE_PREFIX)
      ? designAuditShownPerCode
      : TEXT_ISSUES_PER_GROUP;
    const shown = group.items.slice(0, limit);
    for (const item of shown) {
      process.stdout.write(`${formatTextIssueLine(item)}\n`);
    }
    const hidden = group.items.length - shown.length;
    if (hidden > 0) {
      const suppressed = group.head.suppressed ? " suppressed=true" : "";
      process.stdout.write(
        `[${group.head.severity}] ${group.head.code} and ${hidden} more${suppressed}\n`,
      );
    }
    for (const fix of textGroupFixes(group.head, shown, failOn)) {
      emitTextField("fix", fix);
    }
  }
  process.stdout.write(
    `counts: info=${result.counts.info} warning=${result.counts.warning} error=${result.counts.error}\n`,
  );
  process.stdout.write(`${formatCodeCounts(result.issues)}\n`);
  // The effective failOn appeared only in the `--format github` summary line,
  // so a reviewer reading the default text output could not see why the exit
  // code is what it is.
  process.stdout.write(`fail-on: ${failOn}\n`);
  const overruns = formatTimingOverruns(result.timings);
  if (overruns) {
    process.stdout.write(`${overruns}\n`);
  }
  const families = formatFamilyTimings(result.familyTimings);
  if (families) {
    process.stdout.write(`${families}\n`);
  }
}

/**
 * The `codes:` line: each severity's count followed by its codes, most frequent
 * first, so a reader sees at once whether a run holds anything but one expected
 * code. Suppressed issues are left out, as in the `counts:` line.
 */
function formatCodeCounts(issues: readonly Issue[]): string {
  const parts = (["error", "warning", "info"] as const).map((severity) => {
    const byCode = new Map<string, number>();
    for (const item of issues) {
      if (item.severity === severity && item.suppressed !== true) {
        byCode.set(item.code, (byCode.get(item.code) ?? 0) + 1);
      }
    }
    const total = [...byCode.values()].reduce((sum, count) => sum + count, 0);
    const codes = [...byCode.entries()]
      .sort(([leftCode, left], [rightCode, right]) =>
        right === left ? (leftCode < rightCode ? -1 : 1) : right - left,
      )
      .map(([code, count]) => `${code}: ${count}`);
    return codes.length > 0 ? `${severity}=${total} (${codes.join(", ")})` : `${severity}=0`;
  });
  return `codes: ${parts.join(" ")}`;
}

/**
 * The validator groups that overshot their budget, as one text line, or `null`
 * when everything fit.
 *
 * Printed next to the counts rather than pushed as a finding: how long a run
 * took describes the machine, not the tree, so it must not move
 * `counts.warning` and make the same commit report different totals on a
 * laptop and on a loaded CI runner.
 */
export function formatTimingOverruns(timings: ValidationTimings | undefined): string | null {
  if (!timings) {
    return null;
  }
  const parts: string[] = [];
  if (timings.uiuxMs > timings.uiuxBudgetMs) {
    // The slowest two are the ones to look at. Side by side their times overlap and say only
    // where to look; one after another (`--timings`) each is that validator's own work.
    const slowest = timings.uiuxParts
      .slice(0, 2)
      .map((part) => `${part.name} ${Math.round(part.ms)}ms`);
    const run = timings.uiuxPartsRun === "one-after-another" ? "one after another" : "overlapping";
    const where = slowest.length > 0 ? `; slowest, ${run}: ${slowest.join(", ")}` : "";
    parts.push(
      `uiux=${formatOverrunMs(timings.uiuxMs, timings.uiuxBudgetMs)}ms ` +
        `(budget ${timings.uiuxBudgetMs}ms${where})`,
    );
  }
  if (timings.htmlMockMs > timings.htmlMockBudgetMs) {
    parts.push(
      `htmlMock=${formatOverrunMs(timings.htmlMockMs, timings.htmlMockBudgetMs)}ms ` +
        `(budget ${timings.htmlMockBudgetMs}ms)`,
    );
  }
  // A budget is a target. Said on the line itself, because nothing else is printed for it.
  return parts.length > 0
    ? `timings: over budget ${parts.join(" ")}; a target, not a gate: no finding is raised`
    : null;
}

/**
 * The `--timings` line: each finding family with its time, slowest first, or `null` when the run
 * was not asked for it. The UI/UX group is one entry `uiux`; its checks, which `--timings` runs one
 * after another, follow as its breakdown. The shared Markdown read and the html-mock parser's
 * one-off load belong to no check, so they follow on their own, as part of `uiux` and not extra.
 */
export function formatFamilyTimings(families: ValidationFamilyTimings | undefined): string | null {
  if (!families) {
    return null;
  }
  const list = (entries: ValidationFamilyTimings["sequential"]): string =>
    entries.map((entry) => `${entry.family} ${Math.round(entry.ms)}ms`).join(", ");
  const uiux = families.uiux.length > 0 ? `; uiux one after another: ${list(families.uiux)}` : "";
  const shared = [
    ["shared Markdown read", families.sharedMarkdownReadMs],
    ["html mock parser load", families.htmlMockLoadMs],
  ] as const;
  const ofWhich = shared
    .filter(([, ms]) => ms > 0)
    .map(([name, ms]) => `${name} ${Math.round(ms)}ms`);
  const load = ofWhich.length > 0 ? `; of which ${ofWhich.join(", ")}` : "";
  return `timings: by family ${list(families.sequential)}${uiux}${load}`;
}

const MAX_OVERRUN_DECIMALS = 9;

/**
 * A measurement that already exceeds `budget`, rendered at the coarsest
 * precision that still reads as larger than the budget.
 *
 * Rounding to whole milliseconds unconditionally would print
 * `uiux=2000ms (budget 2000ms)` for a 2000.1ms run — a diagnostic that
 * contradicts the over-budget branch it was printed from — and collapse a
 * fractional custom budget to `0ms (budget 0.1ms)`. So the decimals grow until
 * the rendered value is strictly greater than the budget.
 */
function formatOverrunMs(value: number, budget: number): string {
  for (let decimals = 0; decimals <= MAX_OVERRUN_DECIMALS; decimals += 1) {
    const rendered = value.toFixed(decimals);
    if (Number(rendered) > budget) {
      return rendered;
    }
  }
  return String(value);
}

/**
 * Said on stderr before any work, so a run that outlives its caller's timeout
 * still leaves a line saying what it was doing, and stdout stays the report.
 */
function emitStartedLine(profile: string): void {
  process.stderr.write(`qfai validate: running profile ${profile}...\n`);
}

/**
 * The one line a passing text run prints ahead of `run-log:`: the verdict and
 * its threshold first, then the profile, the counts and the elapsed time, so a
 * pass reads as a run that happened rather than as missing output.
 */
export function formatPassSummary(
  result: ValidationResult,
  failOn: FailOn,
  elapsedMs: number,
): string {
  const plural = (count: number, noun: string): string =>
    `${count} ${noun}${count === 1 ? "" : "s"}`;
  return (
    `qfai validate: passed (fail-on ${failOn}): profile ${result.profile ?? "full"}, ` +
    `${plural(result.counts.error, "error")}, ${plural(result.counts.warning, "warning")}, ` +
    `${(elapsedMs / 1000).toFixed(1)}s`
  );
}

/** The text output's last line; the path comes from the configuration, so it is log data. */
export function formatRunLogLine(runLogPath: string): string {
  return `run-log: ${escapePlainLine(runLogPath)}`;
}

/**
 * The version and the directory it came from — first line of every run.
 *
 * Otherwise `toolVersion` is only inside `validate.json`, which the README calls
 * internal and not a stable external contract, and an `npx qfai` that resolved
 * three directories up, against another branch's lockfile, is indistinguishable
 * in the transcript from one that resolved locally.
 *
 * **Before the work, and in every format.** Printed beside `run-log:` it would
 * be absent from `--format github`, which is the format the shipped SDD loop
 * prescribes (`skills/qfai-sdd/SKILL.md`, `templates/evidence/sdd-spec.md`), so
 * the answer would be missing from the path the product actually runs. Printed
 * after `validateProject` returns, it would be missing from the run that needs
 * it most: an old externally-resolved qfai throwing on a newer project
 * structure leaves a stack trace and nothing about which binary produced it.
 *
 * stdout is safe in both formats — neither puts machine-readable JSON there.
 */
async function emitProvenance(toolVersion: string): Promise<void> {
  process.stdout.write(`${formatProvenanceLine(toolVersion, await resolveToolPackageDir())}\n`);
}

/**
 * The provenance line. It is printed before the format branch, so under `--format github` the
 * runner reads it like any other log line: the install directory is printed as log data, or a
 * directory holding a line break would start a line the runner reads as a workflow command.
 */
export function formatProvenanceLine(toolVersion: string, packageDir: string | null): string {
  const where = packageDir === null ? "resolution unknown" : packageDir;
  return `qfai: ${escapePlainLine(toolVersion)} (${escapePlainLine(where)})`;
}

export function emitGitHubOutput(
  result: ValidationResult,
  root: string,
  jsonPath: string,
  status: { failOn: FailOn; status: RunLogResultStatus; runLogPath: string },
): void {
  const deduped = dedupeIssues(result.issues);
  const dropped = Math.max(result.issues.length - deduped.length, 0);
  const perLevel = capPerLevel(deduped);

  emitGitHubSummary(result, {
    total: deduped.length,
    emitted: perLevel.emitted.length,
    levels: perLevel.levels,
    dropped,
    jsonPath,
    root,
    timingOverruns: formatTimingOverruns(result.timings),
    ...status,
  });

  for (const issue of perLevel.emitted) {
    emitGitHub(issue, status.failOn);
  }
}

/** What one annotation level looked like: how many exist, and how many were emitted. */
export interface LevelTally {
  readonly level: GitHubLevel;
  readonly total: number;
  readonly emitted: number;
}

/**
 * The issues to emit, capped at GitHub's own limit for each level, plus a tally per level.
 *
 * The cap is applied on the level the ANNOTATION carries, not on `issue.severity`, and those are
 * not the same partition: a suppressed error annotates as `notice`. Capping by severity would
 * count a suppressed error against the error budget while the runner counted it against the
 * notice one — so the summary would be wrong in the direction that matters, claiming a level was
 * complete while the runner truncated it. One derivation, used here and by the emitter.
 *
 * Order within a level is preserved, so the first ten of a level are the first ten a reader
 * would have seen.
 */
export function capPerLevel(issues: Issue[]): { emitted: Issue[]; levels: LevelTally[] } {
  const buckets = new Map<GitHubLevel, Issue[]>();
  for (const issue of issues) {
    const level = gitHubLevel(issue);
    const bucket = buckets.get(level);
    if (bucket === undefined) buckets.set(level, [issue]);
    else bucket.push(issue);
  }

  const emitted: Issue[] = [];
  const levels: LevelTally[] = [];
  // A FIXED order, so the note reads the same way from one run to the next rather than in
  // whichever order the issues happened to arrive.
  for (const level of GITHUB_LEVELS) {
    const bucket = buckets.get(level) ?? [];
    if (bucket.length === 0) continue;
    const kept = bucket.slice(0, GITHUB_ANNOTATION_LIMIT_PER_LEVEL);
    emitted.push(...kept);
    levels.push({ level, total: bucket.length, emitted: kept.length });
  }
  return { emitted, levels };
}

/**
 * Whether an issue's severity fails the run's remedy threshold: every error,
 * and a warning when warnings fail the run. It decides whether a text group
 * prints every issue's remedy, the generic fallback included, and whether a
 * GitHub annotation gets its `expected` / `fix` suffix. A warning below the
 * threshold still prints the actions its issues carry (`textGroupFixes`).
 */
function shouldEmitIssueDetail(issue: Issue, failOn: FailOn): boolean {
  if (issue.severity === "error") {
    return true;
  }
  return failOn === "warning" && issue.severity === "warning";
}

/** The three levels GitHub counts separately, in the order the summary reports them. */
export const GITHUB_LEVELS = ["error", "warning", "notice"] as const;

type GitHubLevel = (typeof GITHUB_LEVELS)[number];

/**
 * The level an issue annotates as.
 *
 * Extracted from `emitGitHub` so the per-level cap and the emitter cannot disagree about which
 * budget an issue spends. A suppressed issue is a `notice` whatever its severity, and that is
 * exactly the case a second copy of this expression would get wrong.
 */
export function gitHubLevel(issue: Issue): GitHubLevel {
  if (issue.suppressed) return "notice";
  if (issue.severity === "error") return "error";
  return issue.severity === "warning" ? "warning" : "notice";
}

/** One issue as a GitHub workflow command on stdout. */
export function emitGitHub(issue: Issue, failOn: FailOn): void {
  const level = gitHubLevel(issue);
  // The location metadata is ESCAPED, and by the property rules rather than the message
  // ones. `issue.file` can name a path a pull request chose — so a
  // `file` of `x\n::stop-commands::token` split this line in two and let a fork's pull
  // request inject a workflow command, suppressing or forging every annotation after it.
  //
  // A property value needs `:` and `,` escaped as well as `%` and the newlines: they are the
  // separators GitHub parses the metadata block with, so a `file` containing either changes
  // which properties this command appears to set.
  const file = issue.file ? `file=${escapeGitHubCommandProperty(issue.file)}` : "";
  const line = issue.loc?.line ? `,line=${issue.loc.line}` : "";
  const column = issue.loc?.column ? `,col=${issue.loc.column}` : "";
  const location = file ? ` ${file}${line}${column}` : "";
  const suffix = shouldEmitIssueDetail(issue, failOn)
    ? ` expected=${resolveIssueExpected(issue)} | fix=${resolveIssueFix(issue)}`
    : "";
  const message = escapeGitHubCommandValue(`${issue.code}: ${issue.message}${suffix}`);
  process.stdout.write(`::${level}${location}::${message}\n`);
}

function emitGitHubSummary(
  result: ValidationResult,
  options: {
    total: number;
    emitted: number;
    levels: LevelTally[];
    dropped: number;
    jsonPath: string;
    runLogPath: string;
    root: string;
    failOn: FailOn;
    status: RunLogResultStatus;
    timingOverruns: string | null;
  },
): void {
  const summary = [
    "qfai validate summary:",
    `error=${result.counts.error}`,
    `warning=${result.counts.warning}`,
    `info=${result.counts.info}`,
    `annotations=${options.emitted}/${options.total}`,
    `failOn=${options.failOn}`,
    `result=${options.status.toUpperCase()}`,
  ].join(" ");
  process.stdout.write(`${summary}\n`);

  if (options.timingOverruns) {
    // The measurement is not a finding, so it has no annotation of its own to
    // ride on; without this line a CI run in `--format github` would only
    // carry the overrun inside validate.json#timings.
    process.stdout.write(`::notice::${escapeGitHubCommandValue(options.timingOverruns)}\n`);
  }

  const truncated = options.levels.filter((tally) => tally.emitted < tally.total);
  if (options.dropped > 0 || truncated.length > 0) {
    const details = [
      "qfai validate note:",
      options.dropped > 0 ? `deduped=${options.dropped}` : null,
      // PER LEVEL, because one number cannot express a per-level cap: a run with 5 errors and
      // 200 notices is complete on one level and truncated on the other, and a single
      // `omittedOverLimit=195` reads as though something was lost everywhere.
      truncated.length > 0
        ? `omittedOverLimit=${truncated
            .map((tally) => `${tally.level} ${tally.emitted}/${tally.total}`)
            .join(", ")}`
        : null,
    ]
      .filter(Boolean)
      .join(" ");
    process.stdout.write(`${details}\n`);
    process.stdout.write(
      "qfai validate note: GitHub shows at most 10 annotations per level per step. " +
        "Everything omitted is in the JSON in full.\n",
    );
  }

  // The paths are escaped for DISPLAY only: the runner reads every stdout line as a possible
  // workflow command, so a path carrying a newline would start a line of its own and could open
  // one. The report and run-log are still written to, and recorded at, the original paths.
  const relative = escapePlainLine(toRelativePath(options.root, options.jsonPath));
  const runLog = escapePlainLine(options.runLogPath);
  process.stdout.write(`qfai validate note: see ${relative} or --format text for the details.\n`);
  process.stdout.write(`qfai validate note: see ${runLog} for the run-log.\n`);

  process.stdout.write(
    "qfai validate note: next, qfai report generates report.md (e.g. qfai report).\n",
  );
}

function dedupeIssues(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  const deduped: Issue[] = [];
  for (const issue of issues) {
    const key = issueKey(issue);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(issue);
  }
  return deduped;
}

function issueKey(issue: Issue): string {
  const file = issue.file ?? "";
  const line = issue.loc?.line ?? "";
  const column = issue.loc?.column ?? "";
  const suppressed = issue.suppressed ? "suppressed" : "";
  return [issue.code, issue.severity, issue.message, file, line, column, suppressed].join("|");
}

async function emitJson(
  result: ValidationResult,
  root: string,
  jsonPaths: readonly string[],
): Promise<void> {
  await writeReportFiles(
    root,
    jsonPaths.map((jsonPath) => resolveJsonPath(root, jsonPath)),
    `${JSON.stringify(result, null, 2)}\n`,
    "qfai validate: the validation result",
  );
}

function resolveJsonPath(root: string, jsonPath: string): string {
  return path.isAbsolute(jsonPath) ? jsonPath : path.resolve(root, jsonPath);
}

/**
 * GitHub's own cap on annotations, which is per LEVEL and per STEP.
 *
 * One cap of 100 over the whole run, with a summary printing
 * `annotations=${min(total, 100)}/${total}`, would report a run with 40 errors as
 * `annotations=40/40` — "every finding was emitted" — while the runner displays ten and drops
 * thirty without saying so. The summary is the only thing an operator sees. Measured on the
 * `test (cli)` lane, all three levels sat at exactly ten, so the truncation is the steady state
 * rather than an edge case.
 *
 * Emitting past the cap buys nothing: the runner drops the extras, and a local `--format github`
 * run just prints more lines that no reader gets. What is owed is not a smaller number but an
 * honest report, which is why the per-level tally exists beside this.
 *
 * The cap is per STEP, and a step may run `validate` more than once — so this bounds what THIS
 * invocation emits, not what the step ultimately displays. The note says the rule rather than
 * promising an outcome this process cannot see.
 */
export const GITHUB_ANNOTATION_LIMIT_PER_LEVEL = 10;

/**
 * Human-readable "expected state" per issue code. Exported so a test can assert
 * that every code an emitter can raise at error severity is either catalogued
 * here or explicitly recorded as pending, instead of shipping without one.
 */
export const ISSUE_EXPECTED_BY_CODE: Record<string, string> = {
  "QFAI-SECURITY-001":
    "Tracked names and current file bytes satisfy the configured forbidden-identifier policy.",
  "QFAI-SECURITY-002":
    "Every tracked name and current file is safely scanned within the fixed capacity limits.",
  "QFAI-CFG-001":
    "qfai.config.yaml sets no key that has been retired. A retired key is still parsed so an existing config keeps loading, but nothing reads it, so leaving it in place misreports the gate the tool actually runs.",
  "QFAI-FLOW-005": "Every `--flow` value names an existing BF-NNNN business flow.",
  "QFAI-LAYOUT-001":
    "The configured spec directory uses the story-tree layout without old spec-pack entries.",
  "QFAI-STORY-001": "Every required story-tree policy and contract file exists.",
  "QFAI-STORY-002": "Story-tree IDs are well formed, unique, and consistent with their paths.",
  "QFAI-STORY-003":
    "The decisions and open-questions tables have valid records, and every decision or question a contract rule cites, and every decision a decision row names after Supersedes, Narrows or Reopens, is declared by a row.",
  "QFAI-STORY-004": "Each story has acceptance criteria and examples with valid references.",
  "QFAI-STORY-005":
    "Every business rule and contract reference resolves, and a rule numbered BR-<KIND>-NNNN-NNNN names the kind and number of the contract that declares it.",
  "QFAI-STORY-006":
    "ATDD checks BF and AC annotations. TDD checks EX annotations and separate implementation and test references for each abstract contract rule.",
  "QFAI-STORY-007":
    "The selected profile checks its story annotations in the required test layers: BF and AC in ATDD, EX in TDD.",
  "QFAI-STORY-008":
    "Story annotations name declared IDs, including BR references in source and tests for abstract contracts.",
  "QFAI-STORY-009":
    "Each test exception cites a declared BF, AC, or EX ID in a Test exception: decision row.",
  "QFAI-STORY-010":
    "Decision rows the base holds stay unchanged, question rows the base holds are kept unchanged or deleted once a row names them, and a row the branch adds takes a timestamp ID.",
  "QFAI-STORY-011":
    "The one Mermaid block in each business-flow file's `## Flow` section is a flowchart or sequence diagram.",
  "QFAI-STORY-012":
    "Each section of `01_policy/constraint.md` numbers its IDs from 01 in table order, with the section's prefix: TC, OC or BC.",
  "QFAI-STORY-013":
    "The `## Architecture` section of the contract-layer tech.md draws exactly the layers and dependencies its table lists, and each row depends only on layers in rows below it.",
  "QFAI-STORY-015":
    "Policy, business-flow and contract documents name no file outside `.qfai` by a repository path, so a spec does not depend on a file that changes without a spec review.",
  "QFAI-STORY-016":
    "No spec document states a term `validation.staleTerms` lists, apart from the decision and open-question registers.",
  "QFAI-STORY-020":
    "A decision row says what was decided and why in a few short sentences, so its Content and Approach together stay within 600 characters.",
  "QFAI-STORY-021":
    "When the Stack table of the contract-layer tech.md names a component catalogue, `uiux.registries` in qfai.config.yaml declares at least one registry to procure it from.",
  "QFAI-STORY-022":
    "No spec document's prose and no test title uses a word a glossary row lists under Avoid, so each term keeps the one name the glossary gives it.",
  "QFAI-STORY-023":
    "Every Context a glossary row names is declared by a row of the glossary's `## Contexts` table.",
  "QFAI-DOCSCHEMA-001":
    "Exactly one shipped schema covers each story-tree Markdown file, and the file has the sections, order and content that schema declares and carries no opt-out marker.",
  "QFAI-DOCSCHEMA-002": "The document-schema check runs over the story tree.",
  "QFAI-DELIB-001":
    "Each deliberation record directly under `paths.deliberationDir` holds an `Interview` and an `Agent decisions` section under each stage subheading that holds either, and each table in them has the columns Background, Option 1, Option 2, Option 3, Option 4 (other) and Chosen option number, in that order, with six cells per row.",
  "QFAI-SPACK-102": "No open question is a decision the user was asked for and never took.",
  "QFAI-PROFILE-001":
    "A partial profile does not evaluate every hard gate; a PASS on it is not full-scan coverage.",
  "QFAI-SCAN-002":
    "`validate` runs to completion, so its output is a verdict; a run that could not finish reports that as a finding rather than as a bare stderr line with no counts, no run-log and no validate.json.",
  "QFAI-TOOL-002":
    "The qfai a project's gates run through is the one its own dependency declaration installs, so the gating version is pinned by its own lockfile rather than by whichever checkout `npx` reached first.",
  "QFAI-TOOL-003":
    "The qfai that runs a project's gates is not older than the version the project declares, so a rule that reads a generated file is not judging it by a checker older than the tree.",
  "QFAI-TOOL-004":
    "The qfai that runs a project's gates is the release that wrote its `.qfai/assistant/` tree, as `.qfai/assistant/VERSION` records, so a rule that reads a generated file is not judging it by a checker from another release.",
  "QFAI-TOOL-001":
    "The qfai that runs a project's gates is resolved from inside that project, so the gating version is pinned by its own lockfile; a global install or a monorepo-root hoist is a benign reading of the same path test.",
  "QFAI-PLATFORM-003":
    "Every `--platform` given is read by the profile it is given to; the discussion / sdd / atdd / tdd profiles never reach platform detection, so a value passed there changes nothing about the run.",
  "QFAI-TEST-001":
    "No test file holds a silent placeholder — `it.todo` / `pytest.skip` / `t.Skip` / `@Disabled` / `#[ignore]` and the other dialects' stub forms.",
  "QFAI-TEST-003":
    "No vitest/jest test is parked with a `.skip` modifier; a parked suite is waived per path in `.qfai/waivers.yml` instead.",

  "QFAI-LINK-001":
    "Every qfai-owned entry in .claude/.agents/.codex/.github skill and agent directories is a symlink that resolves.",
  "QFAI-LINK-002":
    "Every `file.md#anchor` citation inside .qfai/assistant/** names a document that is there, and a heading that is in it.",
  "QFAI-HYG-002": "Template/sample artifacts should not remain under `paths.specsDir`.",
  "QFAI-HYG-003":
    "The root `.gitignore` carries every recommended QFAI ignore entry, the root `tmp/` included.",
  "QFAI-CFG-LINK-001":
    "qfai.config.yaml: prototyping.primaryUiContract names a UI-NNNN contract declared under `<paths.contractsDir>/ui/`.",
  "QFAI-CFG-LINK-002":
    "qfai.config.yaml: paths.* points to a directory that does not exist on disk.",
  "QFAI-DCON-030":
    "Root DESIGN.md is required as the brand SSOT for UI-bearing projects (file missing).",
  "QFAI-DCON-033":
    "Root DESIGN.md exists but failed to parse per design-md-spec (front-matter is malformed).",
  "QFAI-DCON-034":
    "Root DESIGN.md must be the project's own brand SSOT, not the unreplaced qfai sample seeded by `qfai init`.",
  // The apply-order family. Each of these reads a column or a declaration that
  // nothing read before them, so a project meeting one of them for the first
  // time has a backlog to work through rather than a single edit.
  "QFAI-CONTRACT-015":
    "Every contract file states its apply order (`-- Depends on:` for SQL, `x-qfai-depends-on` for YAML/JSON), writing `-- Depends on: -` or `x-qfai-depends-on: []` when nothing has to be applied before it.",
  "QFAI-CONTRACT-034":
    "Every contract under a kind directory declares one ID of that kind, is named `<kind>-NNNN-<slug>` after it, and has a contracts.md row that agrees with its ID and file, and, unless the contract is Markdown, with its declared apply order. Every row names a contract file, and no two contracts of one kind share a number.",
  "QFAI-CONTRACT-036":
    "Every table a DB contract's foreign key references is either created by that same contract or by one its declared apply order names, so applying the contracts in the declared order never meets a `REFERENCES` to a table that does not exist yet.",
  // Reads the implementation tree rather than another declaration, so what it
  // reports is a contract and a screen that disagree.
  "QFAI-CONTRACT-037":
    "Every `data-qfai` marker a UI contract writes literally is mentioned by at least one file under the configured source directory, so an element the contract declares is one something on the screen renders.",
  // Without this entry nothing rejects a value here, so a project carrying a
  // typo passes and is never told.
  "QFAI-CONTRACT-038":
    "Every `prototype.mode` a UI contract declares is one this tooling knows, so the contract's own words say what kind of prototype the review is walking. A contract that declares no mode is asked nothing.",
  "QFAI-CONTRACT-040":
    "Every state/status value an API contract mandates must have a representable counterpart in the domain declared by the DB contract(s) bounding the same normalized field name (CHECK ... IN, CREATE TYPE ... AS ENUM, or inline ENUM), unless a DB contract declares it `Derived (not stored)`. Pairing is by normalized field name, not by an explicit pair declaration, so the finding is an error only when every such contract bounds the field with an ENUM.",
  "QFAI-CONTRACT-041": `Every \`${DERIVED_DECLARATION_FORM}\` declaration in a DB contract parses, and every value it names is one the paired API contract requires and the DB domain cannot store. Where no DB contract declares the field at all, a value the API contract requires through an \`enum\` on it is enough. A declaration that does not parse was not read, and one that covers a stored or unrequested value is a claim about the schema that is not true of it.`,
  "QFAI-CONTRACT-042":
    "`screens` in a UI contract is a list, every entry in it is a mapping with an `id` and a `route`, no two entries of one contract share an `id` (each spec's own contract is one), and contracts sharing an `id` state it with the same `title`, `route` and `primary_tasks`, so each entry is a screen every consumer reads.",
  "QFAI-CONTRACT-051":
    "Every `surface` a UI contract screen declares is `application` or `marketing`, so the screen is built and reviewed against a pattern list that exists. A screen that declares no surface is an application screen.",
  "QFAI-CONTRACT-052":
    "Every `omitted` list a UI contract screen declares is a list of mappings, each with a non-blank `part` naming a part the screen leaves out and a non-blank `reason` saying why, so a reviewer can tell a deliberate omission from a missing part.",
  "QFAI-AXE-001":
    "A project whose UI contracts declare a screen with a web route has a selected test file that contains `AxeBuilder` or an `@axe-core/` package name. The check reads the text of the test files only: a comment or an unused import satisfies it too, so whether the routes pass the WCAG 2.2 A and AA rules is shown by the accessibility gate in the repository's `Test` command.",
  "QFAI-CONTRACT-053":
    "Every application screen of a UI contract lists `states` with an entry for each of `default`, `empty`, `loading`, `error` and `success`, a state it cannot reach carrying `none` with the reason, so each state is built rather than assumed. A `surface: marketing` screen is asked nothing.",
  "QFAI-CONTRACT-054":
    "Every application screen of a UI contract declares `navigation`: its shell, entry points and where back leads, or `none` with the reason it sits in no navigation, so the screen is built inside the app. A `surface: marketing` screen is asked nothing.",
  "QFAI-CONTRACT-055":
    "Every `type: list` or `type: table` element of an application screen in a UI contract carries `list`: its columns, search, filters, sort and pagination, or `none` with the reason it has no list behaviour, so the list is built searchable, sortable and paged where it needs to be. A `surface: marketing` screen is asked nothing.",
  "QFAI-CONTRACT-056":
    "Every `pattern` a UI contract screen declares is the ID of a screen type in the shipped business UI pattern reference (`list`, `detail`, `form`, `settings`, `members` or `dashboard`), so the screen is built and reviewed against a type that exists, and a `surface: marketing` screen declares none. A screen that declares no pattern is asked nothing.",
  "QFAI-UITEXT-001":
    "Every plain text in the current prototype pages and the `uiux.surfacePaths` source is exempt (a heading, label, button, link, alert, a short data value that is not a sentence, or the like) or has a `qfai-text` comment with `why` and `without` directly before it, or directly before or first inside an element that holds it, or a `qfai-text-file` comment in its file gives it one.",
  "QFAI-UITEXT-002":
    "Every `qfai-text` comment before a plain text, and every `qfai-text-file` comment, holds exactly a non-empty `why` and a non-empty `without` that say different things.",
  "QFAI-UITEXT-003":
    "When `uiux.surfacePaths` selects `.tsx` or `.jsx` files, the project installs `typescript` so the plain-text check can read them.",
  // The component catalogue warnings read `.qfai/catalog/components.yaml` and are asked of
  // nothing until a project writes it with `qfai catalog components`.
  "QFAI-COMP-001":
    "Every catalogued component that carries a catalogue tag, or that another surface file imports, records its `@source`: a catalogue item and version, or `authored` with a `@reason`.",
  "QFAI-COMP-002": "No two components in the component catalogue realise the same `@pattern`.",
  "QFAI-COMP-003":
    "A surface file renders no raw `<button>`, `<input>` or `<select>` when the component catalogue lists a component whose `@pattern` is that element, outside that component's own file; a hidden input is not counted.",
  "QFAI-COMP-004":
    "The committed component catalogue parses and is the file `qfai catalog components` writes for the current source.",
  "QFAI-COMP-005":
    'Where a component catalogue is installed, no surface file writes `role="dialog"`, `role="menu"`, `role="tablist"` or `aria-modal` by hand outside the file of a component procured from a catalogue.',
  "QFAI-COMP-006":
    "Every catalogued component whose `@pattern` is an interactive widget the procurement rule lists records its WAI-ARIA pattern and keyboard behaviour in `@a11y`.",
  // The design catalogue warnings read `.qfai/catalog/design.tokens.json` and
  // `.qfai/catalog/theme.css`, and are asked of nothing until a project writes them with
  // `qfai catalog design`.
  "QFAI-DCAT-001":
    "The committed design token file is the file `qfai catalog design` writes for the current root DESIGN.md.",
  "QFAI-DCAT-002":
    "The committed Tailwind theme is the file `qfai catalog design` writes for the current root DESIGN.md.",
  "QFAI-DCAT-003":
    "A surface file writes no hex colour that matches none of the colours root DESIGN.md states.",
  // The prototype token warnings read the current prototype pages against root DESIGN.md and
  // need no committed design catalogue.
  "QFAI-DCAT-004":
    "A current prototype page writes no colour that matches none of the colours root DESIGN.md states.",
  "QFAI-DCAT-005":
    "A current prototype page writes no font family that root DESIGN.md does not state.",
  "QFAI-DCAT-006": "A current prototype page writes no radius that root DESIGN.md does not state.",
  "QFAI-DCAT-007": "A current prototype page writes no shadow that root DESIGN.md does not state.",
  "QFAI-DCAT-008":
    "The `@theme` block of a current prototype page is the one `qfai catalog design` writes for the current root DESIGN.md.",
  // The UI research register warnings read `.qfai/catalog/ui-research.yaml`, and are asked of
  // nothing until a prototype run or the specification stage writes it.
  "QFAI-URES-001": "The UI research register has the shape the prototyping contract gives it.",
  "QFAI-URES-002": "Every finding of the UI research register cites a source the register holds.",
  "QFAI-URES-003": "Every UI research register source records where it is and when it is from.",
  // The legacy-pattern warnings read the `uiux.surfacePaths` files, stylesheets included, and
  // admit a pattern only when its replacement is Baseline Widely available.
  "QFAI-LEGACY-001":
    "Every `<script>` a surface file loads from another origin carries an `integrity` attribute (Subresource Integrity).",
  "QFAI-LEGACY-002":
    "A surface stylesheet styles `:user-invalid`, not `:invalid`, so a field shows an error only after the user has interacted with it.",
  "QFAI-LEGACY-003":
    'Where no component catalogue is installed, a surface file builds a modal with the native `<dialog>` element, not `role="dialog"` or `aria-modal` on another element.',
  // The layered spec ladder: US->CAP, AC->US, BR->AC, EX->AC|BR, TC->EX. Each
  // rung raises an even code when the `Parent` is absent and the odd one above
  // it when the `Parent` is there but names nothing the level above defines —
  // the same two states at five different heights.
  "QFAI-ASSETS-003":
    "The contract-layer tech.md holds project values rather than shipped `<...>` slots and TODO/TBD placeholders. qfai-implement reads gate commands from <paths.contractsDir>/tech.md#standard-commands-copy-paste.",
  // Both state the graph, not a path: `paths.skillsDir` is configurable, and
  // the file actually judged is on the finding's `target:` line.
  "QFAI-SKILLS-013":
    "Every file under a skill's `references/` is cited by some document reachable from that skill's `SKILL.md`, so progressive disclosure can reach it.",
  "QFAI-SKILLS-014":
    "Every document under the skills tree can be read, so reference reachability is decided over the whole graph rather than over the part that happened to open.",
  "QFAI-SKILLS-015":
    "Every skill carries both fields a host registers it by: a `name:` that is its own directory, in lowercase letters, digits and single hyphens to 64 characters, and a `description:` with text in it, to 1024 characters and with no `<` or `>` — a skill that should not be offered to the model declares `disable-model-invocation: true` and keeps the description, rather than dropping the field and losing the registration with it.",
  "QFAI-SKILLS-016":
    "The step layer holds only `STEP.md` steps named after their directories; each is owned by `common` or by a skill whose `steps:` lists it, `requires:` names only installed `common-*` steps, every step a skill or a workflow plan names is installed and used.",
  "QFAI-SAAS-001":
    "The saas-package profile finds a design-system attestation at its configured path.",
  "QFAI-SAAS-002":
    "A cross-skill handoff, when present, parses as an object and conforms to the handoff schema.",
  "QFAI-DRIFT-001":
    "The complete decision register reads safely at HEAD and at the base, so the register drift checks compare row by row.",
  "QFAI-DRIFT-002":
    "An example whose row changed since the base branch has a test annotating it that changed too.",
  "QFAI-DRIFT-003":
    "The base branch resolves to a merge base with HEAD, so the drift checks compare against it; the drift profile names the commit it compared with.",
  "QFAI-AUTOPILOT-001":
    "Every `qfai-*` SKILL.md keeps its hard-required bucket to the common entries plus the ones it declares for itself, and names no retired entry. A skill may carry fewer — one it never reads costs a prompt and buys nothing — and never more.",
  "QFAI-ASSISTANT-001": "Every directory under `.qfai/assistant/` is one of the canonical layers.",
  "QFAI-SKILLDOC-001": "A `project_memory:` block in a SKILL.md is the last thing in the file.",
  "QFAI-ASSISTANT-002": "Every canonical `.qfai/assistant/` layer directory is seeded.",
  "QFAI-CFG-002": "Every value in qfai.config.yaml has the type and range its key declares.",
  "QFAI-AGENT-005": "Every agent definition file has each required section heading.",
  "QFAI-AGENT-011": "Every agent definition file carries front matter that parses.",
  "QFAI-AGENT-012": "An agent definition's front-matter `name` equals its file's agent id.",
  "QFAI-ASSETS-001": "The drift-protocol rule file exists under the assistant tree.",
  "QFAI-ASSETS-002": "The test-layers rule file exists under the assistant tree.",
  "QFAI-AUD-001": "Every screen in a UI contract lists at least one `primary_tasks` entry.",
  "QFAI-AUD-004":
    "Source files use design tokens, with raw color literals no more numerous than the configured threshold.",
  "QFAI-AUD-020": "No screen lists more primary tasks than the recommended maximum.",
  "QFAI-AUD-021":
    "Every `primary_tasks` entry has exactly the `id`, `label` and `acceptance` keys.",
  "QFAI-CONSISTENCY-001":
    "A fallback value written beside a design-token reference equals the value the token resolves to.",
  "QFAI-CONSISTENCY-002":
    "Every screen a UI contract defines has an HTML mock; a missing one is optional supplemental evidence.",
  "QFAI-CONTRACT-000":
    "Each of the UI, API and DB contract directories holds at least one contract file.",
  "QFAI-CONTRACT-010": "Every contract file declares a `QFAI-CONTRACT-ID`.",
  "QFAI-CONTRACT-011": "Every contract file declares exactly one `QFAI-CONTRACT-ID`.",
  "QFAI-CONTRACT-012":
    "A contract file's ID starts with the prefix of the kind directory the file sits in.",
  "QFAI-CONTRACT-013": "No two contract files declare the same contract ID.",
  "QFAI-CONTRACT-014":
    "Every contract ID a file lists as a dependency is declared by some contract file.",
  "QFAI-CONTRACT-020": "An API contract file defines an OpenAPI document.",
  "QFAI-CONTRACT-021": "Every UI, API and DB contract file parses.",
  "QFAI-DB-001":
    "No DB contract file holds a destructive SQL operation such as dropping or truncating a table.",
  "QFAI-DB-002":
    "Each table, view or index appears once per DB contract file, so the file reads the same as it is applied.",
  "QFAI-DT-001": "Every design-token file can be read.",
  "QFAI-DT-002": "Every design-token file parses as YAML.",
  "QFAI-DT-003":
    "A design-token file holds at least one token layer: primitive, semantic or component.",
  "QFAI-DT-004": "No design token has an empty value.",
  "QFAI-DT-005": "Every design token has a `$type` the token format defines.",
  "QFAI-DT-006": "Every `platform` a design-token file or token names is a known platform.",
  "QFAI-DT-007": "A design-token file's root is a YAML object.",
  "QFAI-DT-008": "A design-token file's root has a non-empty `version`.",
  "QFAI-DT-009": "A design-token file's root has a non-empty `platform`.",
  "QFAI-DT-010": "A design-token file's root has a non-empty `primitive` object.",
  "QFAI-FLOW-001": "Every Mermaid state diagram in the story tree is declared `stateDiagram-v2`.",
  "QFAI-FLOW-002": "Every transition in a Mermaid state diagram carries a label.",
  "QFAI-FLOW-004": "Every Mermaid flowchart declares its direction: TD, LR, TB, RL or BT.",
  "QFAI-FLOW-006":
    "Every Mermaid diagram the diagram budget counts stays within its node and edge limits.",
  "QFAI-MOCK-001": "An HTML mock is well-formed HTML.",
  "QFAI-MOCK-002": "An HTML mock loads nothing from an external URL.",
  "QFAI-MOCK-003": "An HTML mock holds no script tag.",
  "QFAI-MOCK-004": "Every CSS `var()` in an HTML mock has a fallback value.",
  "QFAI-MOCK-005":
    "An HTML mock that uses CSS custom properties annotates them with token comments.",
  "QFAI-MOCK-006": "An HTML mock that shows state variants includes the default state.",
  "QFAI-MOCK-007": "An HTML mock that shows state variants includes the error state.",
  "QFAI-MOCK-008": "Text and background colors in an HTML mock meet the WCAG AA contrast ratio.",
  "QFAI-MOCK-009": "Touch targets in an HTML mock meet the minimum size for mobile.",
  "QFAI-MOCK-010": "An HTML mock references no local file.",
  "QFAI-MOCK-011": "Every URL in an HTML mock uses a safe scheme.",
  "QFAI-MOCK-012": "An HTML mock has no inline event handler attribute.",
  "QFAI-PLATFORM-001":
    "The platform named on the command line or in qfai.config.yaml is one the platform rules know, so the platform-specific rules apply.",
  "QFAI-PLATFORM-002":
    "A project is detected as a single platform; a cross-platform one such as Electron gets the cross-platform rules.",
  "QFAI-SKILLS-011":
    "The shared delegation baseline has a `## Reviewer Gate Baseline` section, so every skill inherits a reviewer gate.",
  "QFAI-SKILLS-012": "The Reviewer Gate Baseline states every obligation a skill inherits.",
  "QFAI-INSTR-001":
    "Instructions an agent reads state each obligation in plain words, with no capitalised emphasis (MUST, MANDATORY, REQUIRED, CRITICAL, IMPORTANT, NEVER, ALWAYS) and no plea to think hard outside code and quotations.",
  "QFAI-INSTR-002": "A SKILL.md holds at most 500 lines.",
  "QFAI-INSTR-003":
    "A skill's `description` and `when_to_use` hold at most 1,536 characters together, the text a host lists.",
  "QFAI-INSTR-004": "AGENTS.md holds at most 32 KiB, the size a host reads.",
  "QFAI-TEST-002":
    "The stub scan reads every test file the configured globs select, so a clean result shows that no stub exists.",
  "QFAI-VALIDATE-017":
    "A CI run uses a full-scan profile before it declares completion; a stage-gate profile is valid but proves no completion.",
  "QFAI-WAIVER-001":
    "`.qfai/waivers.yml` can be read and parses, and every waiver in it is a well-formed record.",
  "QFAI-WAIVER-002": "No waiver targets a finding that is an error.",
  "QFAI-WAIVER-003": "No waiver in `.qfai/waivers.yml` has passed its `expires` date.",
  "QFAI-WAIVER-004":
    "Every waiver's `rule` names a finding code this run emits and a waiver can suppress.",
  "QFAI-POLICY-001":
    "The shared autopilot policy has its three buckets (auto-decide, ask-user, hard-required), and each skill's own policy lists the hard-required inputs declared for it.",
  "QFAI-POLICY-002": "No skill's auto-decide bucket lists an entry outside the shared allowed set.",
  "QFAI-HANDOFF-001":
    "The handoff schema's field list and each file that writes a handoff name the same fields.",
  "QFAI-MANIFEST-001":
    "The skill manifest schema and the probe that reads it name the same tokens.",
  "QFAI-PROTOSKILL-001": "The prototyping skill claims no capability that is not implemented.",
  "QFAI-PROTOSKILL-003":
    "The prototyping skill documents the supported UI surfaces: web, mobile, desktop and mixed.",
  "QFAI-PROTOSKILL-004":
    "The prototyping skill states that the cli surface is rejected from prototyping execution.",
  "QFAI-PROTOSKILL-005":
    "The prototyping skill has the delegation scope table for the generation, evaluation and build roles.",
  "QFAI-PROTOSKILL-006":
    "The prototyping skill separates contract preconditions from environment preconditions.",
  "QFAI-PROTOSKILL-007":
    "The prototyping skill documents a Playwright invocation that installs nothing, such as `npx --no-install playwright`.",
  "QFAI-PROTOSKILL-008":
    "The prototyping skill documents `qfai doctor --profile prototyping` as its preflight.",
  "QFAI-PROTOSKILL-009": "The prototyping skill has every required section.",
  "QFAI-PROTOSKILL-010": "The prototyping skill states the static-first, file-based default.",
  "QFAI-PROTOSKILL-011":
    "UI responsibilities have a full UI ID. Structured UI contracts also declare their screens.",
  "QFAI-SAAS-003":
    "Every gate the SaaS-package profile skips is named, so a pass on that profile is not read as a full DONE.",
};

/**
 * Human-readable remediation per issue code, for codes whose emitters cannot
 * say more at the call site than the message already does. An emitter that
 * passes `suggested_action` always wins over this catalog: it knows the concrete
 * values that failed the check.
 */
export const ISSUE_FIX_BY_CODE: Record<string, string> = {
  "QFAI-SECURITY-001":
    "Remove forbidden values from tracked names and files, or have the policy owner review the configuration, then rerun validate.",
  "QFAI-SECURITY-002":
    "Restore a readable Git worktree with regular unlinked files and resolve capacity limits, then rerun validate.",
  "QFAI-CONTRACT-034":
    "Correct the named contract's ID, file name or index row, give a contract that shares a number with another of its kind the next free number of that kind, or remove a row that names no contract file, then rerun validate.",
  "QFAI-DRIFT-001":
    "Repair the decision register the finding names, so each listed page and the root table read at HEAD and at the base, then rerun validate.",
  "QFAI-DRIFT-002":
    "Update the tests annotating the named example to its new row, or confirm they already assert it.",
  "QFAI-DRIFT-003":
    "Fetch the base branch so it resolves, or set baseBranch in qfai.config.yaml to a ref this checkout has, then rerun validate.",
  "QFAI-FLOW-005": "Use an existing BF-NNNN ID for --flow, or create the flow before selecting it.",
  "QFAI-LAYOUT-001":
    "Invoke the `/qfai-migration-v1-to-v2` skill in your AI assistant to move the old spec packs to the story tree, then rerun validate.",
  "QFAI-SCAN-002":
    "Fix the unreadable test path or reduce the configured test globs so the selected tests can all be scanned.",
  "QFAI-SPACK-102":
    "Once the user decides, append the decision row naming the question and delete the question row; until then leave it open.",
  "QFAI-STORY-001": "Create the required policy or contract file named in the finding.",
  "QFAI-STORY-002": "Correct the named story-tree ID or directory so the ID and path agree.",
  "QFAI-STORY-003":
    "Repair the named decisions or open-questions row and its required fields, or add the cited decision or question, or correct the citation.",
  "QFAI-STORY-004": "Add the missing AC or EX record and repair the cited story reference.",
  "QFAI-STORY-005":
    "Define the missing business rule or contract, correct the cited reference, or renumber the rule after the contract that declares it.",
  "QFAI-STORY-006":
    "Add a real test in the required layer with a QFAI annotation for the named BF, AC, or EX; an EX annotation goes on a comment line above the test declaration it covers.",
  "QFAI-STORY-007":
    "Remove the named annotation from this test and keep it only in a test of its own layer: BF in E2E, AC in integration or API, EX outside E2E.",
  "QFAI-STORY-008":
    "Correct the annotation to a declared BF, AC, or EX ID, or remove a stale annotation.",
  "QFAI-STORY-010":
    "Restore the named row as the base holds it, name a deleted question in the decision row that settles it, or give a row the branch adds a DEC-yyyymmddhhMMss or OQ-yyyymmddhhMMss ID.",
  "QFAI-STORY-011":
    "Make the `## Flow` section of the named business-flow file exactly one Mermaid flowchart or sequence diagram.",
  "QFAI-STORY-012":
    "Renumber the named section of `constraint.md` from 01 in table order. A constraint ID is positional and is not meant to be cited; where another document cites the old ID, state the limit there in words instead.",
  "QFAI-STORY-013":
    "Order the Architecture rows from the uppermost layer down, so each Depends on names only rows below it, and give the diagram one node per layer and one Upper --> Lower edge per Depends on entry, nothing more.",
  "QFAI-STORY-015":
    "State the fact in the document in words, or cite a document under `.qfai` instead of the outside file.",
  "QFAI-STORY-016":
    "Rewrite the named line to match the decision that replaced the term, or remove the term from `validation.staleTerms` if the line is right.",
  "QFAI-STORY-020":
    "Rewrite the row under its ID in the short form: the decision and its reason in one to three sentences, with the detail where it already lives.",
  "QFAI-STORY-021":
    "Add the catalogue's registry to `uiux.registries` in qfai.config.yaml, a name and a URL template carrying `{name}`, or write exactly `none` in the Component catalogue row if the project adopts no catalogue.",
  "QFAI-STORY-022":
    "Replace the word with the term the glossary row names, or remove the word from that row's Avoid cell if the line is right.",
  "QFAI-STORY-023":
    "Add a row naming the context to the glossary's `## Contexts` table, or correct the Context cell.",
  "QFAI-DOCSCHEMA-001":
    "Rewrite the named section in the shape its qfai-sdd template shows, and remove the opt-out marker if the finding names it. Move a document no schema covers out of the spec tree.",
  "QFAI-DELIB-001":
    "Add the missing section under the named stage, or under the record when no stage is named, as its heading and an empty six-column table when the run has no row for it, or rewrite the named table header or row in the six-column shape the deliberation record template shows. A committed record may be edited to repair its table layout only, never its content: restore a column or a missing cell, and leave every option and answer as it was written.",
  "QFAI-DOCSCHEMA-002":
    "Install the qfai package with its dependencies, so @jackchuka/mdschema is present, then rerun validate.",
  // The finding already names the offending key and the release the window
  // closes at; this is the catalog half, which `qfai report` renders for
  // codes whose `issue(...)` sites carry no `suggested_action` of their own.
  "QFAI-CFG-001":
    "Delete the named key from qfai.config.yaml. It changes no behaviour, so removing it is not a settings change — every validator already runs as if it were absent.",
  // All four declared-mapping paths (blank cell, several directories, a CAP on
  // two rows, two CAPs on one directory) pass no `suggested_action`, and one
  // repair covers them: the `Spec` cell is the mapping, so the fix is always to
  // make each row name exactly one directory that no other row names.
  "QFAI-SKILLS-016":
    "Run `qfai init --force` to restore the shipped step tree. For a step of the project's own, fix the `STEP.md` or the skill's `steps:` or `requires:` the message names: rename a `SKILL.md` under the step layer to `STEP.md`, match `name:` to the directory, set `owner:` to `common` or to the skill that lists the step, keep a step's or a skill's `requires:` to a list of installed `common-*` steps, and list a common step a skill's body runs in that skill's `requires:`.",
  "QFAI-AUTOPILOT-001":
    "Drop the entries the message names from the SKILL.md hard-required bucket, or declare one this skill really consumes for that skill. `qfai init --force` regenerates the shipped wording.",
};

/** Printed as `expected` when a code has no catalog entry. */
export const UNCATALOGUED_EXPECTED = "Rule compliance";

/** Printed as `fix` when a code has neither a `suggested_action` nor a catalog entry. */
export const UNCATALOGUED_FIX = "Follow the expected rule and rerun validate.";

/**
 * Human-readable "expected state" a report prints for an issue code. Exported so
 * the catalog entry for a code can be asserted against the single definition the
 * emitting validator uses, instead of drifting from it silently.
 *
 * `issue.rule` is deliberately not a fallback: it holds an internal rule token
 * (`htmlMock.externalUrl`), and printing it in the `expected` field made a missing
 * catalog entry look like a value rather than an omission.
 */
export function resolveIssueExpected(issue: Issue): string {
  return ISSUE_EXPECTED_BY_CODE[issue.code] ?? UNCATALOGUED_EXPECTED;
}

/** Remediation a report prints for an issue: emitter first, then catalog. */
export function resolveIssueFix(issue: Issue): string {
  return issue.suggested_action ?? ISSUE_FIX_BY_CODE[issue.code] ?? UNCATALOGUED_FIX;
}

/**
 * One labelled field under an issue. A value can carry repository text, so it is printed as log
 * data, and each further line continues under the value's first character behind a `| `.
 */
function emitTextField(label: string, value: string): void {
  const [first = "", ...rest] = plainLines(value);
  process.stdout.write(`  ${label}: ${first}\n`);
  for (const line of rest) {
    process.stdout.write(`  ${" ".repeat(label.length)}| ${line}\n`);
  }
}

/**
 * What starts every further line of an issue's message in the text output.
 *
 * Not spaces alone: the GitHub runner strips the leading whitespace of a log line before it
 * looks for `::`, so a message line `  ::stop-commands::<token>` indented with spaces would
 * still silence every annotation after it. The bar makes the line's first visible character
 * QFAI's own.
 */
const MESSAGE_CONTINUATION = "  | ";

/** A multi-line value as its lines, each printed as log data (`escapePlainLine`). */
function plainLines(value: string): string[] {
  return value.split(/\r\n|\n/).map(escapePlainLine);
}

/**
 * A workflow command's message under `--format github`. The runner decodes `%25`, `%0D` and
 * `%0A` back, so a multi-line message stays multi-line in the annotation. Every other control
 * character then shows as the visible escape the text output uses (`escapeControlCharacter`):
 * it cannot open a command, but left raw an ESC sequence or a bell would act on the log viewer.
 */
function escapeGitHubCommandValue(value: string): string {
  return escapeControlCharacters(
    value.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A"),
  );
}

/**
 * Repository-derived text inside one plain output line, in the text output and in the plain
 * summary lines of `--format github`, printed as log data. Every control character shows as a
 * visible escape: a line break as `\r` or `\n`, so the value cannot start a log line of its own,
 * a tab as `\t`, and any other as `\u` and four hexadecimal digits, so a terminal or a CI log
 * viewer does not act on it. The runner decodes `%XX` only inside a workflow command, so a plain
 * line keeps `%` as written.
 *
 * A `\` already in the value is not escaped, so a value holding a real line break and one holding
 * the two characters `\` and `n` print the same. The escape keeps a line from carrying a command;
 * it is not meant to be decoded back, and doubling every `\` would garble each Windows path the
 * output prints.
 *
 * `##[` prints as `##\[`: the runner also reads the older `##[<command>]` form, and it looks for
 * that one anywhere in a line, so neither the issue's own prefix nor a continuation bar would
 * stop `##[stop-commands]<token>`.
 */
function escapePlainLine(value: string): string {
  return escapeControlCharacters(value).replace(/##\[/g, "##\\[");
}

/** Every character of `value` as `escapeControlCharacter` prints it. */
function escapeControlCharacters(value: string): string {
  let escaped = "";
  for (const char of value) {
    escaped += escapeControlCharacter(char);
  }
  return escaped;
}

/** One character as `escapePlainLine` prints it. */
function escapeControlCharacter(char: string): string {
  const code = char.codePointAt(0) ?? 0;
  if (code === 0x0a) return "\\n";
  if (code === 0x0d) return "\\r";
  if (code === 0x09) return "\\t";
  const control = code < 0x20 || (code >= 0x7f && code <= 0x9f);
  return control ? `\\u${code.toString(16).toUpperCase().padStart(4, "0")}` : char;
}

/**
 * One workflow-command PROPERTY value.
 *
 * The message escapes above plus `:` and `,`, which are the separators GitHub parses the
 * metadata block with — `%` first, or it would re-encode the escapes that follow it.
 */
function escapeGitHubCommandProperty(value: string): string {
  return escapeGitHubCommandValue(value).replace(/:/g, "%3A").replace(/,/g, "%2C");
}
