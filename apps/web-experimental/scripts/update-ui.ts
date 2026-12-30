// Takes another quickdraw-ui, and looks whether all still works with it: the newest one on npm, or the version that the
// argument names, such as `0.4.1`. To try something before its release, name a commit, or a branch or a pull request
// as git calls it (`refs/pull/10/head`). That one comes from GitHub, as TypeScript.
// See .claude/rules/web-experimental.md.
import { execFileSync, spawnSync } from "node:child_process";
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { whichUi } from "./parts.ts";

const NAME = "@fitzzero/quickdraw-ui";
const REPOSITORY = "https://github.com/fitzzero/quickdraw-ui";
const root = "../..";
/** What a command says. It throws when that goes wrong, and by then the command has said why. */
const answerOf = (command: string, args: readonly string[]): string =>
  execFileSync(command, args, { encoding: "utf8" }).trim();

function commitOf(ref: string): string {
  if (/^[0-9a-f]{40}$/u.test(ref)) return ref;
  // A tag can have a name of its own, and then its commit is in the last line
  const found = answerOf("git", ["ls-remote", REPOSITORY, ref, `${ref}^{}`])
    .split("\n")
    .at(-1);
  const commit = /^[0-9a-f]{40}/u.exec(found ?? "")?.[0];
  if (commit === undefined) throw new Error(`${REPOSITORY} has no ${ref}`);
  return commit;
}

/**
 * Every package that names it gets the same: a board's page and the server that keeps the board have to agree on what a
 * stroke is.
 */
function take(address: string): void {
  for (const path of globSync("{apps,packages}/*/package.json", { cwd: root })) {
    const manifest = readFileSync(`${root}/${path}`, "utf8");
    const other = manifest.replace(/(?<="@fitzzero\/quickdraw-ui": ")[^"]+/u, () => address);
    if (other !== manifest) writeFileSync(`${root}/${path}`, other);
  }
  // With the repo's own bun: another version moves other packages in the lockfile too
  const own = /(?<="packageManager": ")bun@[\d.]+/.exec(
    readFileSync(`${root}/package.json`, "utf8"),
  );
  const write = [own?.[0] ?? "bun", "install", "--lockfile-only"];
  execFileSync("bunx", write, { cwd: root, stdio: "inherit" });
}

const [asked = "latest"] = process.argv.slice(2);
const before = whichUi().name;
if (asked === "latest" || /^v?\d+\.\d+\.\d+/u.test(asked)) {
  const wanted = `${NAME}@${asked.replace(/^v/u, "")}`;
  const version = answerOf("npm", ["view", wanted, "version", "--workspaces=false"]);
  // bun would take the newest patch for `^`. Once this one is in the lockfile, it stays there
  take(version);
  take(`^${version}`);
} else {
  take(`https://github.com/fitzzero/quickdraw-ui/archive/${commitOf(asked)}.tar.gz`);
}
// With the one that made `node_modules`. Another version gives some folders in there another name, and then two halves
// of one package don't find each other: the server got no line to its database any more
execFileSync("bun", ["install", "--frozen-lockfile"], { cwd: root, stdio: "inherit" });
console.log(`
quickdraw-ui was ${before}, and is ${whichUi().name} now. "What to change in your app" is in its changelog:
${REPOSITORY}/blob/main/CHANGELOG.md
`);

// The types, a server that keeps boards, and each page in a real browser, with a board and the library among them. Which
// files a page loads, and when, only those tests know
for (const check of [
  ["typecheck"],
  ["--cwd", "apps/api", "test:int", "board"],
  ["test:browser", "--project", "quickdraw-ui desk"],
]) {
  const { status } = spawnSync("bun", ["run", ...check], { cwd: root, stdio: "inherit" });
  if (status !== 0) process.exit(1);
}
