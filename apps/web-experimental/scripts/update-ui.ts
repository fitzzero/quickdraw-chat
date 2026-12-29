// Takes another quickdraw-ui, and looks whether all still works with it: the last commit of its `dev`, or
// what the argument names. That's a commit, or a branch, a tag or a pull request as git calls it
// (`refs/pull/10/head`). See .claude/rules/web-experimental.md.
import { execFileSync, spawnSync } from "node:child_process";
import { globSync, readFileSync, writeFileSync } from "node:fs";

const repository = "https://github.com/fitzzero/quickdraw-ui";
function commitOf(ref: string): string {
  if (/^[0-9a-f]{40}$/u.test(ref)) return ref;
  // A tag can have a name of its own, and then its commit is in the last line
  const asked = ["ls-remote", repository, ref, `${ref}^{}`];
  const found = execFileSync("git", asked, { encoding: "utf8" }).trim().split("\n").at(-1) ?? "";
  const commit = /^[0-9a-f]{40}/u.exec(found)?.[0];
  if (commit === undefined) throw new Error(`${repository} has no ${ref}`);
  return commit;
}
const commit = commitOf(process.argv[2] ?? "refs/heads/dev");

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

// The types, a server that keeps boards, and the library and a board in a real browser
for (const check of [
  "typecheck",
  "--cwd apps/api test:int board",
  "test:browser tests/lab.spec.ts tests/board.spec.ts",
]) {
  const { status } = spawnSync("bun", ["run", ...check.split(" ")], {
    cwd: root,
    stdio: "inherit",
  });
  if (status !== 0) process.exit(1);
}
