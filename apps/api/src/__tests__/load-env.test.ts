// scripts/load-env.sh, which the API's dev server, the database scripts and
// the MCP server run through: .env.local over .env.infra, and the environment
// the script starts with over both.
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const SCRIPT = resolve(process.cwd(), "../../scripts/load-env.sh");

/** A repository root of its own: the script, and the two env files. */
const root = mkdtempSync(join(tmpdir(), "load-env-"));
mkdirSync(join(root, "scripts"));
copyFileSync(SCRIPT, join(root, "scripts", "load-env.sh"));
writeFileSync(
  join(root, ".env.infra"),
  ["# defaults", "FROM_INFRA=infra", "SHARED=infra", "STARTED_WITH=infra", ""].join("\n"),
);
writeFileSync(
  join(root, ".env.local"),
  ["SHARED=local", 'LOCAL_ONLY="two words"', "export STARTED_WITH=local"].join("\n"),
);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/** The environment a command started through the script sees. */
function loaded(env: Record<string, string>): Record<string, string> {
  const output = execFileSync("bash", [join(root, "scripts", "load-env.sh"), "env"], {
    encoding: "utf8",
    // nothing from this process's environment but PATH: no Codespaces or
    // container flags choose another infra file
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", ...env },
  });
  return Object.fromEntries(
    output
      .split("\n")
      .filter((line) => line.includes("="))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  );
}

describe("scripts/load-env.sh", () => {
  it("layers .env.local over .env.infra", () => {
    expect(loaded({})).toMatchObject({
      FROM_INFRA: "infra",
      SHARED: "local",
      LOCAL_ONLY: "two words",
      STARTED_WITH: "local",
    });
  });

  it("never overrides the environment it starts with, whichever file sets the variable", () => {
    expect(loaded({ STARTED_WITH: "real value", FROM_INFRA: "" })).toMatchObject({
      STARTED_WITH: "real value",
      FROM_INFRA: "",
      SHARED: "local",
    });
  });

  it("keeps a Codespace's forwarded ports private unless CODESPACE_PUBLIC_PORTS=true", async () => {
    // a gh that records how it was called
    const bin = join(root, "bin");
    const calls = join(root, "gh-calls");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "gh"), `#!/usr/bin/env bash\necho "$@" >> "${calls}"\n`);
    chmodSync(join(bin, "gh"), 0o755);
    const codespace = {
      PATH: `${bin}:${process.env.PATH ?? "/usr/bin:/bin"}`,
      CODESPACES: "true",
      CODESPACE_NAME: "fork-dev",
      // ports of its own, whatever the script's default is in this app
      BACKEND_PORT: "5001",
      FRONTEND_PORT: "5002",
    };

    loaded(codespace);
    // the call runs in the background: give it the time it would take
    await new Promise<void>((done) => {
      setTimeout(done, 300);
    });
    expect(existsSync(calls)).toBe(false);

    loaded({ ...codespace, CODESPACE_PUBLIC_PORTS: "true" });
    await expect.poll(() => existsSync(calls), { timeout: 5000 }).toBe(true);
    expect(readFileSync(calls, "utf8")).toContain(
      "ports visibility 5001:public 5002:public -c fork-dev",
    );
  });
});
