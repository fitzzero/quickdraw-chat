// What a deploy stands on and nobody sees before the next one: the two scripts
// that .github/workflows/deploy.yml asks, and the processes in pm2.config.cjs.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = resolve(process.cwd(), "../..");
const folder = mkdtempSync(join(tmpdir(), "deploy-"));

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

interface Ran {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}
/** Runs one of the root's scripts with `env` alone (and PATH). */
function run(script: string, args: string[], env: Record<string, string> = {}): Ran {
  const { status, stdout, stderr } = spawnSync("bash", [join(ROOT, "scripts", script), ...args], {
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", ...env },
  });
  return { status, stdout, stderr };
}

describe("scripts/deploy-addresses.sh", () => {
  /** What it says to a settings file with these lines. */
  function addresses(...lines: string[]): Ran {
    const file = join(folder, "env.yaml");
    writeFileSync(file, `${["NODE_ENV: production", ...lines].join("\n")}\n`);
    return run("deploy-addresses.sh", [file]);
  }
  const API = "API_URL: https://api.books.test";
  const WEB = "CLIENT_URL: https://books.test";
  const BOTH = [
    "NEXT_PUBLIC_API_URL=https://api.books.test",
    "NEXT_PUBLIC_SITE_URL=https://books.test",
    "",
  ].join("\n");

  it("gives the web app both addresses", () => {
    expect(addresses(WEB, API)).toEqual({ status: 0, stdout: BOTH, stderr: "" });
  });

  it.each([
    ["double quotes", 'API_URL: "https://api.books.test"'],
    ["single quotes", "API_URL: 'https://api.books.test'"],
    ["quotes and a comment", 'API_URL: "https://api.books.test" # the API'],
    ["a comment", "API_URL: https://api.books.test  # the API"],
    ["a slash at its end", "API_URL: https://api.books.test/"],
    ["the end of a line from Windows", "API_URL: https://api.books.test\r"],
  ])("leaves out %s", (_what, line) => {
    expect(addresses(WEB, line).stdout).toBe(BOTH);
  });

  it.each([
    ["is missing", []],
    ["is missing", ["API_URL:"]],
    ["is missing", ['API_URL: ""']],
    ["is missing", ["# API_URL: https://api.books.test"]],
    ["nobody finds this app", ["API_URL: https://api.example.com"]],
    ["nobody finds this app", ["API_URL: http://localhost:4100"]],
    ["nothing else", ["API_URL: http://api.books.test"]],
    ["nothing else", ["API_URL: api.books.test"]],
    ["nothing else", ["API_URL: https://api.books.test/v1"]],
    ["nothing else", ["API_URL: https://api.books.test $(id)"]],
  ])("stops, and says what to set: it %s, with %j", (why, lines) => {
    const { status, stdout, stderr } = addresses(WEB, ...lines);
    expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
    expect(stderr).toMatch(/^::error::API_URL in .+ Set it|^::error::API_URL in .+ has to be/);
    expect(stderr).toContain(why);
  });

  it("says all that is wrong at once", () => {
    const { stderr } = addresses("CLIENT_URL: https://app.example.com");
    expect(stderr).toContain("API_URL in");
    expect(stderr).toContain("CLIENT_URL in");
  });
});

describe("scripts/deploy-places.sh", () => {
  const BOTH = { DEPLOY_API: "cloud-run", DEPLOY_WEB: "cloud-run" };
  /** What a run deploys, and what its summary says. */
  function places(env: Record<string, string>): Ran & { summary: string } {
    const file = join(folder, "summary.md");
    writeFileSync(file, "");
    const ran = run("deploy-places.sh", [], { GITHUB_STEP_SUMMARY: file, ...env });
    return { ...ran, summary: readFileSync(file, "utf8") };
  }
  const outputs = (api: string, web: string, migrate: string): string =>
    `api=${api}\nweb=${web}\nmigrate=${migrate}\n`;

  it("deploys nothing until a project says where, and says how to", () => {
    const { status, stdout, summary } = places({ EVENT: "push", DEPLOY_API: "", DEPLOY_WEB: "" });
    expect({ status, stdout }).toEqual({ status: 0, stdout: outputs("", "", "") });
    expect(summary).toMatch(/API:.+`DEPLOY_API` switches it on.+`cloud-run`/);
    expect(summary).toMatch(/Web app:.+`DEPLOY_WEB` switches it on.+`cloud-run`, `cloudflare`/);
  });

  it("deploys each part that has a place, and migrates only with the API", () => {
    expect(places({ EVENT: "push", ...BOTH }).stdout).toBe(
      outputs("cloud-run", "cloud-run", "true"),
    );
    expect(places({ EVENT: "push", DEPLOY_WEB: "cloud-run" }).stdout).toBe(
      outputs("", "cloud-run", ""),
    );
  });

  it("brings the web app to Cloudflare, too, and never the API", () => {
    const cloudflare = { EVENT: "push", ...BOTH, DEPLOY_WEB: "cloudflare" };
    expect(places(cloudflare).stdout).toBe(outputs("cloud-run", "cloudflare", "true"));
    expect(places({ ...cloudflare, DEPLOY_API: "cloudflare" })).toMatchObject({
      status: 1,
      stdout: "",
    });
  });

  it.each(["DEPLOY_API", "DEPLOY_WEB"])("stops at a name in %s that it doesn't know", (name) => {
    const { status, stdout, stderr, summary } = places({ EVENT: "push", ...BOTH, [name]: "moon" });
    expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
    expect(stderr).toContain(`${name} is "moon"`);
    expect(summary).toContain(`\`${name}\` is "moon"`);
  });

  it.each([
    ["skip", "true", "true", outputs("cloud-run", "cloud-run", "")],
    ["auto", "false", "true", outputs("", "cloud-run", "true")],
    ["auto", "true", "false", outputs("cloud-run", "", "true")],
    ["only", "true", "true", outputs("", "", "true")],
  ])(
    "by hand: migrations %s, API %s, web %s",
    (DB_MIGRATIONS, CHOSEN_API, CHOSEN_WEB, expected) => {
      const env = { EVENT: "workflow_dispatch", DB_MIGRATIONS, CHOSEN_API, CHOSEN_WEB };
      expect(places({ ...BOTH, ...env }).stdout).toBe(expected);
      // and nothing without a place, whatever somebody chooses
      expect(places(env).stdout).toBe(outputs("", "", ""));
    },
  );
});

describe("pm2.config.cjs", () => {
  interface App {
    readonly name: string;
    readonly args?: string;
    readonly env: Record<string, string>;
  }
  const hasApps = (value: unknown): value is { apps: App[] } =>
    typeof value === "object" && value !== null && "apps" in value;
  /** The four processes, in a folder with these two files. */
  function apps(files: Record<string, string>): App[] {
    const config = join(folder, "pm2.config.cjs");
    copyFileSync(join(ROOT, "pm2.config.cjs"), config);
    for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
    const loaded: unknown = createRequire(import.meta.url)(config);
    return hasApps(loaded) ? loaded.apps : [];
  }

  it("has production from .env.prod and a development instance from .env.dev", () => {
    const [api, web, devApi, devWeb] = apps({
      // nobody gets the demo sign-in in production by a line in there
      ".env.prod":
        "NODE_ENV=development\nJWT_SECRET='of #1 production' # a secret\nFRONTEND_PORT=5101 # the web\n",
      ".env.dev": "JWT_SECRET=of-dev\nFRONTEND_PORT=5102\n",
    });
    expect(api?.env).toMatchObject({
      NODE_ENV: "production",
      JWT_SECRET: "of #1 production",
      DOTENV_CONFIG_PATH: join(folder, ".env.prod"),
    });
    expect(devApi?.env).toMatchObject({ NODE_ENV: "development", JWT_SECRET: "of-dev" });
    // the API's secrets stay out of the web server
    expect(web).toMatchObject({
      args: "start -H 0.0.0.0 -p 5101",
      env: { NODE_ENV: "production" },
    });
    expect(web?.env).not.toHaveProperty("JWT_SECRET");
    expect(devWeb?.args).toBe("start -H 0.0.0.0 -p 5102");
  });
});
