#!/usr/bin/env node
/**
 * The dependency audit (`bun run audit`): `bun audit` over bun.lock, without
 * the advisories ignored below.
 *
 *   bun run audit                     fail on every open advisory (a pull
 *                                     request into main, and the daily check)
 *   bun run audit --new-since <ref>   fail only on what the checkout adds to
 *                                     <ref> (every other pull request)
 *   bun run audit --markdown          print the report as Markdown, for the
 *                                     issue .github/workflows/advisories.yml
 *                                     keeps
 *
 * Exit codes: 0 nothing to do, 1 findings, 2 the audit could not run.
 *
 * An advisory is known by its package and its GHSA id, because `bun audit`
 * does not say which copy it found: a second affected copy of a package that
 * already has the advisory does not count as new.
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * An advisory is ignored only while no release inside its parent's range
 * fixes it and its vector does not reach this app. Each entry names the copy
 * it covers, why it does not reach the app and when it comes out. An entry
 * covers every copy of its package, so keep the list short and read it again
 * whenever the lockfile moves. An entry that matches nothing any more fails
 * the audit: take it out. The `overrides` in the root package.json are the
 * other half: they lift a copy that a parent pins narrowly onto a patched
 * release (.claude/rules/security.md lists them).
 */
const IGNORES = [
  {
    id: "GHSA-g7r4-m6w7-qqqr",
    package: "esbuild",
    copy: "tsup's own esbuild 0.27 (tsup 8 takes ^0.27), the only affected copy",
    reason:
      "low: esbuild's development server reads any file on Windows, and tsup never starts that server",
    until: "tsup moves to esbuild 0.28.1 or later",
  },
  // ── quickdraw-game:start ──
  {
    id: "GHSA-mrhx-c7xc-m3w5",
    package: "zod",
    copy: "@discord/embedded-app-sdk's zod 3 (the app's own zod is 4.6.7)",
    reason:
      "high: validating an oversized constrained collection exhausts memory, fixed in zod 4.6.6 and no 3.x release; this copy only checks the Discord client's messages inside the Activity's page",
    until: "the SDK moves to zod 4",
  },
  // ── quickdraw-game:end ──
];

/** The audit itself failed: it says nothing about the dependencies. */
class AuditError extends Error {}

const keyOf = (entry) => `${entry.package} ${entry.id}`;

/**
 * The advisories in the output of `bun audit --json`, one for each package
 * and GHSA id. Without a network bun prints nothing there and exits 1, as it
 * does for a finding, so anything but a JSON object is an error.
 */
export function parseAudit(stdout) {
  let report;
  try {
    report = JSON.parse(stdout);
  } catch {
    throw new AuditError("bun audit printed no JSON");
  }
  if (report === null || typeof report !== "object" || Array.isArray(report)) {
    throw new AuditError("bun audit printed JSON of an unknown shape");
  }
  const found = new Map();
  for (const [name, advisories] of Object.entries(report)) {
    if (!Array.isArray(advisories)) {
      throw new AuditError(`bun audit printed no list of advisories for ${name}`);
    }
    for (const { id, url, severity, title } of advisories) {
      const ghsa = /GHSA(?:-[0-9a-z]{4}){3}/.exec(url ?? "")?.[0];
      const advisory = { package: name, id: ghsa ?? String(id), url, severity, title };
      found.set(keyOf(advisory), advisory);
    }
  }
  return [...found.values()];
}

/**
 * What the audit fails on. `open`: the advisories in `head` that no entry
 * ignores. `stale`: the entries that match nothing in `head`. With a `base`,
 * both leave out what was already so there, and `known` counts the open
 * advisories left out.
 */
export function judge({ head, base, ignores }) {
  const inHead = new Set(head.map(keyOf));
  const inBase = base && new Set(base.map(keyOf));
  const ignored = new Set(ignores.map(keyOf));
  const unignored = head.filter((advisory) => !ignored.has(keyOf(advisory)));
  const open = unignored.filter((advisory) => !inBase?.has(keyOf(advisory)));
  const stale = ignores.filter(
    (entry) => !inHead.has(keyOf(entry)) && (!inBase || inBase.has(keyOf(entry))),
  );
  return { open, stale, known: unignored.length - open.length };
}

/** As a code span: a title from outside then mentions nobody and links nothing. */
const code = (text) => `\`${String(text).replace(/`/g, "'").replace(/\s+/g, " ")}\``;
const row = (cells) => `| ${cells.map((cell) => cell.replace(/\|/g, "\\|")).join(" | ")} |`;

/** The findings as Markdown, or "" when there are none. */
export function toMarkdown({ open, stale }) {
  const parts = [];
  if (open.length > 0) {
    parts.push(
      [
        row(["Package", "Severity", "Advisory", "Title"]),
        row(["---", "---", "---", "---"]),
        ...open.map((advisory) =>
          row([
            code(advisory.package),
            String(advisory.severity),
            advisory.url ? `[${advisory.id}](${advisory.url})` : advisory.id,
            code(advisory.title),
          ]),
        ),
      ].join("\n"),
      "Update the package or lift it with an override. Ignore it in `scripts/audit.mjs` only with a reason and an end (`.claude/rules/security.md`).",
    );
  }
  if (stale.length > 0) {
    parts.push(
      "These entries of the ignore list in `scripts/audit.mjs` match nothing any more. Take them out:",
      stale.map((entry) => `- ${code(entry.package)} ${entry.id}`).join("\n"),
    );
  }
  return parts.join("\n\n");
}

function toText({ open, stale, known }, since) {
  const lines = [];
  if (open.length > 0) {
    lines.push(since ? `Advisories this change adds to ${since}:` : "Open advisories:");
    for (const { package: name, severity, id, title, url } of open) {
      lines.push(`  ${name} (${severity}) ${id}: ${title}`, `    ${url}`);
    }
    lines.push(
      "Update the package or lift it with an override. Ignore it in scripts/audit.mjs only with a reason and an end.",
    );
  }
  if (stale.length > 0) {
    lines.push("Ignored in scripts/audit.mjs, but nothing matches any more. Take them out:");
    for (const entry of stale) lines.push(`  ${keyOf(entry)}`);
  }
  if (lines.length === 0) {
    lines.push(since ? `No advisories added to ${since}.` : "No open advisories.");
  }
  if (known > 0) {
    lines.push(`${known} open already on ${since}: the daily check reports those.`);
  }
  return lines.join("\n");
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    timeout: 120_000,
  });
  if (result.error) throw new AuditError(`${command} did not run: ${result.error.message}`);
  return result;
}

function auditIn(directory) {
  const { stdout, stderr, status } = run("bun", ["audit", "--json"], directory);
  let advisories;
  try {
    advisories = parseAudit(stdout);
  } catch (error) {
    if (error instanceof AuditError) error.message += `\n${stderr.trim()}`;
    throw error;
  }
  if (status !== 0 && advisories.length === 0) {
    throw new AuditError(`bun audit exited ${status} without an advisory\n${stderr.trim()}`);
  }
  return advisories;
}

/** The advisories of another commit, from its lockfile alone (no install). */
function auditAt(ref) {
  const commit = run("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], ROOT);
  if (commit.status !== 0) throw new AuditError(`no commit ${ref} in this checkout`);
  const sha = commit.stdout.trim();
  const listed = run("git", ["ls-tree", "--name-only", sha, "bun.lock"], ROOT);
  if (listed.status !== 0) throw new AuditError(`cannot read ${ref}\n${listed.stderr.trim()}`);
  // A base without a lockfile vouches for nothing: every advisory is new
  if (listed.stdout.trim() === "") return [];

  const directory = mkdtempSync(join(tmpdir(), "audit-"));
  try {
    for (const file of ["bun.lock", "package.json"]) {
      const shown = run("git", ["show", `${sha}:${file}`], ROOT);
      if (shown.status !== 0) throw new AuditError(`no ${file} at ${ref}\n${shown.stderr.trim()}`);
      writeFileSync(join(directory, file), shown.stdout);
    }
    return auditIn(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function main(args) {
  let since;
  let markdown = false;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--markdown") markdown = true;
    else if (args[index] === "--new-since" && args[index + 1]) since = args[(index += 1)];
    else throw new AuditError("usage: bun run audit [--new-since <ref>] [--markdown]");
  }
  const base = since === undefined ? undefined : auditAt(since);
  const result = judge({ head: auditIn(ROOT), base, ignores: IGNORES });
  const report = markdown ? toMarkdown(result) : toText(result, since);
  if (report !== "") console.log(report);
  return result.open.length + result.stale.length > 0 ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error("The audit could not run:", error instanceof AuditError ? error.message : error);
    process.exitCode = 2;
  }
}
