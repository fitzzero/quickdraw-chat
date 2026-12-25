// .claude/hooks/disallow-direct-pr.sh, which sends an agent on a Conveyor card
// to Conveyor's pull request tool, and the portability of the root's shell
// scripts: they run with the grep of macOS too.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(process.cwd(), "../..");
const HOOK = join(ROOT, ".claude/hooks/disallow-direct-pr.sh");
const PULLS = "https://api.github.com/repos/a/b/pulls";

/** The hook's answer to one Bash command, on a Conveyor card unless `env` says otherwise. */
function runHook(
  command: string,
  env: Record<string, string> = { CONVEYOR_TASK_ID: "card" },
): { status: number | null; stdout: string; stderr: string } {
  const { status, stdout, stderr } = spawnSync("bash", [HOOK], {
    encoding: "utf8",
    input: JSON.stringify({ tool_input: { command } }),
    // nothing from this process's environment but PATH: a pod sets the
    // Conveyor variables itself
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", ...env },
  });
  return { status, stdout, stderr };
}

const PASSED = { status: 0, stdout: "", stderr: "" };

describe(".claude/hooks/disallow-direct-pr.sh", () => {
  it.each([
    ["gh pr create --fill", "gh pr create"],
    ["git push && gh  pr create --fill", "gh  pr create"],
    ["git request-pull main origin", "git request-pull"],
    ["hub pull-request", "hub pull-request"],
    ["glab mr create", "glab mr create"],
  ])("refuses `%s` on a card, with the reason on stderr", (command, matched) => {
    const result = runHook(command);
    expect(result).toMatchObject({ status: 2, stdout: "" });
    expect(result.stderr).toContain(`Use the create_pull_request tool instead of '${matched}'`);
  });

  it.each([
    `curl -X POST ${PULLS}`,
    `curl -XPOST ${PULLS}`,
    `curl -sX post ${PULLS}`,
    `curl ${PULLS}/1 -X "PATCH"`,
    `curl --request=PUT ${PULLS}/1/merge`,
    `curl --request delete ${PULLS}/1/requested_reviewers`,
    `curl -d @body.json ${PULLS}`,
    `curl -sSd '{"title":"a"}' ${PULLS}`,
    `curl --data-raw '{"title":"a"}' ${PULLS}`,
    `curl -F title=a ${PULLS}`,
    `curl --form title=a ${PULLS}`,
    `curl --json '{"title":"a"}' ${PULLS}`,
    `wget --post-data='{"title":"a"}' ${PULLS}`,
    `wget --method=POST ${PULLS}`,
    // over several lines, and with separators inside the body
    `curl ${PULLS} \\\n  -H "Accept: application/json" \\\n  -X POST`,
    `curl -d '{\n  "title": "a; b | c && d"\n}' ${PULLS}`,
    `curl -s ${PULLS} 2>&1 -d @body.json`,
  ])("refuses the write `%s`", (command) => {
    const result = runHook(command);
    expect(result).toMatchObject({ status: 2, stdout: "" });
    expect(result.stderr).toContain("instead of direct GitHub API calls");
  });

  it.each([
    "gh pr view 1",
    "gh pr checks 1",
    "git push -u origin HEAD",
    `curl ${PULLS}/1`,
    `curl -sSfL -H "Accept: application/json" ${PULLS}/1`,
    `curl -X GET ${PULLS}`,
    `wget -qO- ${PULLS}/1`,
    // a flag of another command
    `curl -s ${PULLS}/1 | cut -d, -f1`,
    `curl -s ${PULLS}/1 && curl -X POST https://example.com`,
    `# it doesn't write\ncurl -s ${PULLS}/1\ncurl -d a=b https://example.com`,
    "curl -X POST https://api.github.com/repos/a/b/issues",
  ])("lets `%s` pass", (command) => {
    expect(runHook(command)).toEqual(PASSED);
  });

  it.each(["gh pr create --fill", `curl -X POST ${PULLS}`])(
    "lets `%s` pass outside Conveyor",
    (command) => {
      expect(runHook(command, {})).toEqual(PASSED);
    },
  );
});

describe("the root's shell scripts", () => {
  it("never use grep's Perl patterns, which macOS does not have", () => {
    const files = execFileSync("git", ["ls-files", "*.sh", ".husky/*", ".claude/hooks/*"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\n")
      // A hook in JavaScript (quickdraw's no-bare-bun.mjs) runs no grep
      .filter((file) => file !== "" && !file.endsWith(".mjs"))
      // It still uses them. The next quickdraw release ships its replacement:
      // drop this line when the file goes.
      .filter((file) => file !== ".claude/hooks/disallow-bare-bun.sh");
    expect(files).toContain(".claude/hooks/disallow-direct-pr.sh");

    const perl = files.flatMap((file) =>
      readFileSync(join(ROOT, file), "utf8")
        .split("\n")
        .map((line, index) => ({ line, at: `${file}:${String(index + 1)}` }))
        .filter(({ line }) => /\bgrep\b[^|;]*\s(?:-[a-zA-Z]*P|--perl-regexp)/.test(line))
        .map(({ at }) => at),
    );
    expect(perl).toEqual([]);
  });
});
