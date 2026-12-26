// Takes the newest quickdraw-ui: the last commit of its `dev`, or of what the
// argument names (`refs/pull/10/head`). See .claude/rules/web-experimental.md.
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, writeFileSync } from "node:fs";

const repository = "https://github.com/fitzzero/quickdraw-ui";
const ref = process.argv[2] ?? "refs/heads/dev";
const found = execFileSync("git", ["ls-remote", repository, ref], { encoding: "utf8" });
const commit = /^[0-9a-f]{40}/.exec(found)?.[0];
if (commit === undefined) throw new Error(`${repository} has no ${ref}`);

// Every package that names it gets the same commit: a board's page and the
// server that keeps the board have to agree on what a stroke is.
const root = "../..";
for (const path of globSync("{apps,packages}/*/package.json", { cwd: root })) {
  const manifest = readFileSync(`${root}/${path}`, "utf8");
  const pinned = manifest.replace(/(?<=quickdraw-ui\/archive\/)\w{40}/, commit);
  if (pinned !== manifest) writeFileSync(`${root}/${path}`, pinned);
}

// With the repo's own bun: another version moves other packages in the lockfile too
const bun = /(?<="packageManager": ")bun@[\d.]+/.exec(readFileSync(`${root}/package.json`, "utf8"));
execFileSync("bunx", [bun?.[0] ?? "bun", "install"], { cwd: root, stdio: "inherit" });
