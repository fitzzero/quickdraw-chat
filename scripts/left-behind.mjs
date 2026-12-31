#!/usr/bin/env node
/**
 * What a new app still has of the template that it was made from, and shouldn't:
 *
 *   node scripts/left-behind.mjs <folder>
 *
 * - one of the template's names: its own, the one that it had before, its
 *   repository's, those of its deploy, and its package scope if the app has
 *   another one;
 * - something that is gone, and that a file still speaks of: a file, a folder,
 *   a script or a package of the workspace;
 * - markers of a part that is gone, or a block that nobody has closed;
 * - a link in a text that leads nowhere;
 * - a folder that has lost all its files.
 *
 * scripts/try-fork.sh asks it. The folder's first commit is the template as it
 * was, so nothing here has to know a name. Exit code 1 if there is any of that.
 */

import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const APP = resolve(process.argv[2] ?? ".");
const git = (...args) =>
  execFileSync("git", args, { cwd: APP, encoding: "utf8", maxBuffer: 2 ** 28 });
const linesOf = (text) => text.split("\n").filter((line) => line !== "");
/** Also a link whose target isn't installed is there. */
const isThere = (path) => lstatSync(join(APP, path), { throwIfNoEntry: false }) !== undefined;

const TEMPLATE = git("rev-list", "--max-parents=0", "HEAD").trim();
const inTemplate = (file) => git("show", `${TEMPLATE}:${file}`);
const before = linesOf(git("ls-tree", "-r", "--name-only", TEMPLATE));
const now = linesOf(git("ls-files", "--cached", "--others", "--exclude-standard")).filter(isThere);

/** Files that speak of the template on purpose, or that nobody writes by hand. */
const ON_PURPOSE = [
  // how the app compares itself with the template
  /^docs\/template-chassis\.md$/,
  // each takes one part out, and names what it takes and who calls it
  /^scripts\/strip-\w+\.mjs$/,
  /^bun\.lock$/,
  // nobody may change a migration that a database has, so it says what was there on its day
  /^packages\/db\/prisma\/migrations\//,
];
const texts = now
  .filter((file) => !ON_PURPOSE.some((pattern) => pattern.test(file)))
  // no links: what they lead to isn't the app's
  .filter((file) => lstatSync(join(APP, file)).isFile())
  .map((file) => ({ file, text: readFileSync(join(APP, file), "utf8") }))
  .filter(({ text }) => !text.includes("\0"));

const found = [];
/** Looks for each word in every line, but not in a longer word, unless that counts too. */
function search(words, { inLonger = false } = {}) {
  const any = [...words].map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const pattern = new RegExp(inLonger ? any : `(?<![\\w@-])(?:${any})(?![\\w-])`, "i");
  for (const { file, text } of texts) {
    for (const [index, line] of text.split("\n").entries()) {
      // the README and the changelog say what the app was made from, and with what
      if (line.includes("init-fork.sh") && line.includes(repository)) continue;
      const [word] = pattern.exec(line) ?? [];
      if (word !== undefined) found.push(`${file}:${index + 1} names ${word}: ${line.trim()}`);
    }
  }
}

// ── The template's names ────────────────────────────────────────────────
const manifest = (text) => JSON.parse(text);
const { name } = manifest(inTemplate("package.json"));
const own = manifest(readFileSync(join(APP, "package.json"), "utf8")).name;
const only = (pattern, file) => {
  const [, value] = pattern.exec(inTemplate(file)) ?? [];
  if (value === undefined) throw new Error(`${file} doesn't say ${pattern}`);
  return value;
};
const repository = only(
  /^git remote add template https:\/\/github\.com\/(.+)\.git$/m,
  "docs/template-chassis.md",
);
const site = new URL(only(/^CLIENT_URL: (.+)$/m, "apps/api/env.cloudrun.yaml")).hostname;
const scopeOf = (text) => manifest(text).name.split("/")[0];
const scope = scopeOf(inTemplate("apps/web/package.json"));
// its name, and the one that it had before: something of it can still have that one
const both = [name, only(/^BEFORE="(.+)"$/m, "scripts/init-fork.sh")].flatMap((one) =>
  ["-", "_", " "].map((sign) => one.replaceAll("-", sign)),
);
// also in a longer name (…-api, …_test), unless this app's own is one
search(both, { inLonger: !both.some((one) => own.includes(one)) });
search([
  // the template's owner has no repository with this app's name
  ...[repository, `${dirname(repository)}/${own}`],
  // the site and whatever else is at its domain
  ...[site, site.split(".").slice(-2).join(".")],
  only(/^ADMIN_EMAILS: (.+)$/m, "apps/api/env.cloudrun.yaml"),
  ...(scopeOf(readFileSync(join(APP, "apps/web/package.json"), "utf8")) === scope ? [] : [scope]),
]);

// ── What is gone ────────────────────────────────────────────────────────
/** All folders that these files are in. */
const foldersOf = (files) => {
  const folders = new Set();
  for (const file of files) {
    for (let folder = dirname(file); folder !== "."; folder = dirname(folder)) folders.add(folder);
  }
  return folders;
};
/** Conveyor writes these for the repository that it's connected to, and the docs say so. */
const COMES_LATER = [
  ".github/workflows/conveyor-prebake.yml",
  ".devcontainer/conveyor/docker-compose.yml",
];
const gone = before.filter((file) => !isThere(file) && !COMES_LATER.includes(file));
const names = new Set(now.map((file) => basename(file)));
const stems = new Set([...names].map((file) => file.split(".")[0]));
const folders = foldersOf(now);
const endOf = (folder) => folder.split("/").slice(-2).join("/");
const ends = new Set([...folders].map(endOf));
const dead = new Set(gone);
for (const file of gone) {
  const [base, [stem]] = [basename(file), basename(file).split(".")];
  // index.ts and SKILL.md are names that many have
  if (!names.has(base) && !/^(?:index|[A-Z]+)\./.test(base)) dead.add(base);
  // a component or a class goes by its file's name
  if (/^[A-Z][a-z]+[A-Z]/.test(stem) && !stems.has(stem)) dead.add(stem);
}
for (const folder of foldersOf(gone)) {
  if (folders.has(folder)) continue;
  dead.add(folder);
  if (folder.includes("/") && !ends.has(endOf(folder))) dead.add(endOf(folder));
}
const manifestsOf = (files) => files.filter((file) => basename(file) === "package.json");
const scriptsNow = new Set(
  manifestsOf(now).flatMap((file) =>
    Object.keys(manifest(readFileSync(join(APP, file), "utf8")).scripts ?? {}),
  ),
);
for (const file of manifestsOf(before)) {
  const { scripts = {}, name: packageName } = manifest(inTemplate(file));
  if (!isThere(file)) dead.add(packageName);
  for (const script of Object.keys(scripts).filter((one) => !scriptsNow.has(one))) {
    dead.add(/[:-]/.test(script) ? script : `run ${script}`);
  }
}
search(dead);

// ── Markers, links and folders ──────────────────────────────────────────
for (const { file, text } of texts) {
  const open = new Set();
  for (const [, part, end] of text.matchAll(/── quickdraw-(\w+):(start|end) ──/g)) {
    // each part has a script that takes it out later, as long as it's there
    if (!isThere(`scripts/strip-${part}.mjs`)) found.push(`${file} has a marker of ${part}`);
    if ((end === "start") === open.has(part)) found.push(`${file} has a stray ${end} of ${part}`);
    if (end === "start") open.add(part);
    else open.delete(part);
  }
  for (const part of open) found.push(`${file} has a block of ${part} without an end`);
  if (!/\.mdx?$/.test(file)) continue;
  for (const [, link] of text.matchAll(/\]\(([^)\s#]+)[^)]*\)/g)) {
    if (/^[a-z]+:/i.test(link) || existsSync(join(APP, dirname(file), link))) continue;
    found.push(`${file} has a link that leads nowhere: ${link}`);
  }
}
const ignored = new Set(
  linesOf(git("ls-files", "--others", "--ignored", "--exclude-standard", "--directory")),
);
// Not every empty one: with `CI` set, `next build` makes one of its own (`apps/web/cache`)
const hadFiles = foldersOf(before);
(function walk(folder) {
  const inside = readdirSync(join(APP, folder), { withFileTypes: true });
  if (inside.length === 0 && hadFiles.has(folder)) found.push(`${folder} is empty`);
  for (const one of inside) {
    const path = folder === "" ? one.name : `${folder}/${one.name}`;
    if (one.isDirectory() && path !== ".git" && !ignored.has(`${path}/`)) walk(path);
  }
})("");

if (found.length > 0) {
  console.error(`Left behind in ${own}:\n  ${found.join("\n  ")}`);
  process.exit(1);
}
console.log(`Nothing of ${name} is left behind in ${own}, and nothing speaks of what is gone.`);
