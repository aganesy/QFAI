import type { Stats } from "node:fs";
import { constants as fsConstants } from "node:fs";
import { copyFile, lstat, mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";

import { readBoundedRegularFile } from "../../shared/boundedRead.js";
import { hasErrnoCode, isEnoent } from "./errno.js";

export type CopyOptions = {
  force: boolean;
  dryRun: boolean;
  /**
   * Conflict behavior when force=false.
   * - "error" (default): abort if any destination file already exists.
   * - "skip": do not treat existing files as conflicts (they will be skipped).
   */
  conflictPolicy?: "error" | "skip";
  /**
   * Exclude specific relative paths from copying.
   * - Files under these paths are never copied.
   * - They do not participate in conflict detection.
   */
  exclude?: string[];
  /** Relative paths kept read-only even in force mode. Reachable regular files are reported as skipped. */
  reportOnly?: readonly string[];
};

export type CopyResult = {
  copied: string[];
  skipped: string[];
  /**
   * Destinations not written because an entry above them is a link or not a directory, or, under
   * `force`, because the destination itself is a directory, a FIFO, a socket or a device.
   */
  refused: string[];
  /**
   * The skipped destinations, among those a copy without `force` found already there or saw
   * another writer create during the copy, whose content is not known to be the template's: it
   * differs, or the destination could not be read to compare (a file with no read permission, a
   * FIFO, a device). A later release's template can differ from the one the project holds, and
   * these are the files only `force` brings up to date.
   */
  kept: string[];
};

export async function copyTemplateTree(
  sourceRoot: string,
  destRoot: string,
  options: CopyOptions,
): Promise<CopyResult> {
  const files = await collectTemplateFiles(sourceRoot);
  return copyListedTemplateFiles(files, sourceRoot, destRoot, options);
}

export async function copyTemplatePaths(
  sourceRoot: string,
  destRoot: string,
  relativePaths: string[],
  options: CopyOptions,
): Promise<CopyResult> {
  const allFiles: string[] = [];
  for (const relPath of relativePaths) {
    const fullPath = path.join(sourceRoot, relPath);
    const files = await collectTemplateFiles(fullPath);
    for (const file of files) allFiles.push(file);
  }

  return copyListedTemplateFiles(allFiles, sourceRoot, destRoot, options);
}

/** Copies a previously enumerated list of source files under the template root. */
export async function copyListedTemplateFiles(
  files: readonly string[],
  sourceRoot: string,
  destRoot: string,
  options: CopyOptions,
): Promise<CopyResult> {
  const copied: string[] = [];
  const skipped: string[] = [];
  const refused: string[] = [];
  const kept: string[] = [];
  const conflicts: string[] = [];
  const reportOnly = new Set(options.reportOnly?.map(resolveTemplateDestinationRelativePath));

  const excludePrefixes = (options.exclude ?? [])
    .map((p) => p.replace(/^[\\/]+/, "").replace(/[\\/]+$/, ""))
    .filter((p) => p.length > 0)
    // Spelled with the platform separator, as the relative paths are compared: a prefix that
    // keeps an inner `/` never matches on Windows.
    .map((p) => p.replace(/[\\/]+/g, path.sep) + path.sep);

  const isExcludedRelative = (relative: string): boolean => {
    if (excludePrefixes.length === 0) {
      return false;
    }
    const normalized = relative.replace(/[\\/]+/g, path.sep);
    return excludePrefixes.some(
      (prefix) => normalized === prefix.slice(0, -1) || normalized.startsWith(prefix),
    );
  };

  // A destination found there before the copy and one created by another writer during it are the
  // same outcome, so both are skipped and both are compared with the template.
  const skipExisting = async (file: string, dest: string): Promise<void> => {
    if ((await compareInstalled(file, dest)) === "different") kept.push(dest);
    skipped.push(dest);
  };

  const conflictPolicy = options.conflictPolicy ?? "error";

  if (!options.force && conflictPolicy === "error") {
    for (const file of files) {
      const relative = resolveTemplateDestinationRelativePath(path.relative(sourceRoot, file));
      if (isExcludedRelative(relative) || reportOnly.has(relative)) {
        continue;
      }
      const dest = path.join(destRoot, relative);
      if ((await blockedAncestor(destRoot, dest)) !== undefined) {
        continue;
      }
      if (!(await shouldWrite(dest, options.force))) {
        conflicts.push(dest);
      }
    }

    if (conflicts.length > 0) {
      throw new Error(formatConflictMessage(conflicts));
    }
  }

  for (const file of files) {
    const relative = resolveTemplateDestinationRelativePath(path.relative(sourceRoot, file));
    if (isExcludedRelative(relative)) {
      continue;
    }
    const dest = path.join(destRoot, relative);
    if (reportOnly.has(relative)) {
      try {
        if (
          (await blockedAncestor(destRoot, dest)) === undefined &&
          (await lstatOrUndefined(dest))?.isFile()
        ) {
          await skipExisting(file, dest);
        }
      } catch (error) {
        if (!hasErrnoCode(error) || (error.code !== "EACCES" && error.code !== "EPERM"))
          throw error;
        refused.push(dest);
      }
      continue;
    }

    // Asked before `shouldWrite`, which reads a destination it cannot reach as
    // occupied and would count it as skipped. `copyFile` follows a linked
    // directory above the destination, so the write would land wherever the
    // link points; a file above it leaves nowhere to write.
    if ((await blockedAncestor(destRoot, dest)) !== undefined) {
      refused.push(dest);
      continue;
    }

    if (!(await shouldWrite(dest, options.force))) {
      await skipExisting(file, dest);
      continue;
    }
    // A forced file copy can replace a regular file or a symlink. Keep other
    // destination entries in place. Opening a FIFO for writing can wait for a reader.
    if (options.force && refusesForcedFileCopy(await lstatOrUndefined(dest))) {
      refused.push(dest);
      continue;
    }
    // A forced copy over a file that already holds the template's bytes changes
    // nothing, so it is reported as skipped rather than written.
    if (options.force && (await compareInstalled(file, dest)) === "same-bytes") {
      skipped.push(dest);
      continue;
    }
    // An overwrite follows a link at the destination, and truncates an inode
    // every hard-linked name shares. Either one is replaced as an entry, so its
    // target and its other names keep their content.
    if (options.force && !options.dryRun) {
      const existing = await lstatOrUndefined(dest);
      if (existing !== undefined && (existing.isSymbolicLink() || existing.nlink > 1)) {
        await rm(dest);
      }
    }

    if (!options.dryRun) {
      await mkdir(path.dirname(dest), { recursive: true });
      // EXCLUSIVE unless the caller asked to overwrite, and `copied` records only what this call
      // actually created.
      //
      // `shouldWrite` answered a question about a moment that has passed. A second process — another
      // `qfai init`, or the adopter's own editor — can create the file between that check and this
      // copy, and a plain `copyFile` then OVERWRITES it, and the path lands in `copied` as if
      // this call had created it. `COPYFILE_EXCL` makes the create the decision, and an `EEXIST` means the
      // adopter won the race — which is the same outcome `shouldWrite` intended for a file that was
      // already there.
      if (!options.force) {
        try {
          await copyFile(file, dest, fsConstants.COPYFILE_EXCL);
        } catch (error) {
          if (hasErrnoCode(error) && error.code === "EEXIST") {
            await skipExisting(file, dest);
            continue;
          }
          throw error;
        }
      } else {
        await copyFile(file, dest);
      }
    }
    copied.push(dest);
  }

  return { copied, skipped, refused, kept };
}

/**
 * How `dest` compares with `source`, each read once. `"same-text"` means equal once line endings
 * are read as `\n`: a checkout that converts them is not an edit.
 *
 * A link, a shared inode or an entry that is not a regular file is `"different"`: a forced copy
 * replaces a link or a shared inode as an entry and refuses a directory, a FIFO, a socket or a
 * device. A destination the bounded reader refuses also counts as different. A plain run lists
 * an unreadable file as kept, and a forced copy writes over it because its bytes may differ.
 * Writing `\r\n` for every `\n` at most doubles the text size. The reader bounds the
 * comparison at twice the template's size.
 */
async function compareInstalled(
  source: string,
  dest: string,
): Promise<"same-bytes" | "same-text" | "different"> {
  const existing = await lstatOrUndefined(dest);
  if (existing === undefined || !existing.isFile() || existing.nlink > 1) return "different";
  const wanted = await readFile(source);
  const present = await readBoundedRegularFile(dest, wanted.length * 2);
  if (present === undefined) return "different";
  if (wanted.equals(present)) return "same-bytes";
  const normalize = (bytes: Buffer): string => bytes.toString("utf-8").replace(/\r\n?/g, "\n");
  return normalize(wanted) === normalize(present) ? "same-text" : "different";
}

/** Whether an existing entry prevents writing a template file to its path. */
function refusesForcedFileCopy(entry: Stats | undefined): boolean {
  return entry !== undefined && !entry.isFile() && !entry.isSymbolicLink();
}

/** `lstat`, or `undefined` when nothing is at `target`. Other faults propagate. */
async function lstatOrUndefined(target: string) {
  try {
    return await lstat(target);
  } catch (error) {
    if (isEnoent(error)) return undefined;
    throw error;
  }
}

/** The first entry between `root` and `target` that is a symbolic link or not a directory, if any. */
export async function blockedAncestor(root: string, target: string): Promise<string | undefined> {
  let current = root;
  for (const segment of path.relative(root, path.dirname(target)).split(path.sep)) {
    if (segment === "") continue;
    current = path.join(current, segment);
    const entry = await lstatOrUndefined(current);
    if (entry === undefined) return undefined;
    if (entry.isSymbolicLink() || !entry.isDirectory()) return current;
  }
  return undefined;
}

function resolveTemplateDestinationRelativePath(relative: string): string {
  return relative.replace(/[\\/]+/g, path.sep);
}

function formatConflictMessage(conflicts: string[]): string {
  return [
    "Conflicts with existing files. Stopping to stay safe.",
    "",
    "Conflicting files:",
    ...conflicts.map((conflict) => `- ${conflict}`),
    "",
    "To overwrite them and continue, re-run with --force.",
  ].join("\n");
}

export async function collectTemplateFiles(root: string): Promise<string[]> {
  const entries: string[] = [];
  if (!(await exists(root))) {
    return entries;
  }

  // A caller may name a single file rather than a directory — `qfai init`
  // copies each story-tree seed file and each shipped workflow file by its own
  // path. Without this, `readdir` throws ENOTDIR on the path.
  //
  // Still propagates, and now says what it could not classify. `exists()` two
  // lines above asks `lstat`, which SUCCEEDS on a symlink whose reparse type
  // the OS will not follow — a Windows `git worktree` writes every
  // `.claude/skills/*` that way — so the entry is present and the next line
  // demanded that `stat` resolve it, unguarded, with `EPERM` escaping as a bare
  // Node message naming neither the template tree nor the reason.
  //
  // Not swallowed. This module's history is the argument: its comments record
  // `catch(() => false)` and `catch(() => [])` each being REMOVED for turning a
  // failing filesystem into a confidently clean report, and skipping an
  // unreadable template entry is that shape — `qfai init` would report a
  // successful copy of a tree it never read.
  const kind = await stat(root).catch((error: unknown) => {
    throw new Error(
      `Cannot determine the template entry's kind: ${root} — ` +
        (error instanceof Error ? error.message : String(error)),
      { cause: error },
    );
  });
  if (kind.isFile()) {
    entries.push(root);
    return entries;
  }

  const items = await readdir(root, { withFileTypes: true });
  for (const item of items) {
    const fullPath = path.join(root, item.name);
    if (item.isDirectory()) {
      const nested = await collectTemplateFiles(fullPath);
      for (const file of nested) entries.push(file);
      continue;
    }
    if (item.isFile()) {
      entries.push(fullPath);
    }
  }

  return entries;
}

async function shouldWrite(target: string, force: boolean): Promise<boolean> {
  if (force) {
    return true;
  }
  return !(await exists(target));
}

/**
 * Whether anything occupies `target` — **including a symlink that resolves to
 * nothing**.
 *
 * `access` follows the link, so a dangling one answered "free" and the copy
 * that followed wrote through it: `copyFile` resolves the symlink and creates
 * the target, so a link pointing outside the project turned `qfai init` into a
 * writer of fixed content at an arbitrary path. `lstat` asks about the entry
 * itself, which is the question being asked.
 *
 * A read error other than absence answers "occupied": create-only must not
 * overwrite a path it could not look at.
 */
async function exists(target: string): Promise<boolean> {
  try {
    await lstat(target);
    return true;
  } catch (error: unknown) {
    return !isEnoent(error);
  }
}
