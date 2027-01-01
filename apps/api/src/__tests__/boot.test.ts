// The API's start, in a process of its own. It loads what traces need only when
// they are on. And its boot checks: `src/index.ts` refuses to
// start, before it listens or reaches the database, on a production setting
// missing outside NODE_ENV development and test, on a development sign-in
// turned on or a default grant above Read there, and in every NODE_ENV on a TRUST_PROXY it will not take,
// only some of the three settings for notifications,
// a web app off localhost without API_URL, a malformed ENCRYPTION_KEY, a DB_QUERY_TIMEOUT_MS that is no number and a wrong share of traces.
// The MCP server (`src/mcp-server.ts`) refuses the same default grants.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const ENTRY = resolve(process.cwd(), "src/index.ts");
const MCP_ENTRY = resolve(process.cwd(), "src/mcp-server.ts");
const TSX = resolve(process.cwd(), "node_modules/.bin/tsx");

/** An empty working directory: no file with settings in it. */
const cwd = mkdtempSync(join(tmpdir(), "api-boot-"));

afterAll(() => {
  rmSync(cwd, { recursive: true, force: true });
});

/** Every setting production needs, so a case can drop one. */
const SETTINGS = {
  DATABASE_URL: "postgresql://boot:boot@127.0.0.1:1/boot",
  JWT_SECRET: "a-boot-test-secret-of-at-least-32-characters",
  CLIENT_URL: "https://app.example.com",
  API_URL: "https://api.example.com",
  ENCRYPTION_KEY: "0".repeat(64),
  // somebody has to be able to sign in
  GITHUB_CLIENT_ID: "boot-client-id",
  GITHUB_CLIENT_SECRET: "boot-client-secret",
};

/** How a server's process ended: its exit code and what it wrote. */
interface Ended {
  status: number | null;
  stdout: string;
  stderr: string;
}

/** Starts `entry` with `env` alone (and PATH, no .env.local), and says how it ended. */
function start(entry: string, env: Record<string, string>): Ended {
  const { status, stdout, stderr } = spawnSync(TSX, [entry], {
    cwd,
    encoding: "utf8",
    timeout: 60_000,
    env: {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      DOTENV_CONFIG_PATH: join(cwd, "none"),
      ...env,
    },
  });
  return { status, stdout, stderr };
}

/** Starts the API. */
function boot(env: Record<string, string>): { status: number | null; output: string } {
  const { status, stdout, stderr } = start(ENTRY, env);
  return { status, output: `${stdout}${stderr}` };
}

/** Makes a server say which packages for traces it loads. */
const SAYS_WHAT_IT_LOADS = join(cwd, "says-what-it-loads.mjs");
writeFileSync(
  SAYS_WHAT_IT_LOADS,
  `import { registerHooks } from "node:module";
  registerHooks({
    load(url, context, next) {
      const [, name] = /node_modules\\/(@opentelemetry\\/[^/]+|@prisma\\/instrumentation)\\//.exec(url) ?? [];
      if (name) console.log("loads " + name);
      return next(url, context);
    },
  });`,
);

it.each([
  ["off", {}, []],
  [
    "on",
    { OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318" },
    [
      "@opentelemetry/exporter-trace-otlp-proto",
      "@opentelemetry/resources",
      "@opentelemetry/sdk-trace-node",
      "@prisma/instrumentation",
    ],
  ],
])(
  "loads what traces need only when they are on: %s",
  { timeout: 60_000 },
  (_what, env, packages) => {
    // it ends by itself, at a check that comes after the traces
    const { output } = boot({
      NODE_ENV: "development",
      TRUST_PROXY: "true",
      NODE_OPTIONS: `--import ${SAYS_WHAT_IT_LOADS}`,
      ...env,
    });
    expect(output).toContain("refusing to start");
    const loaded = new Set([...output.matchAll(/^loads (.+)$/gmu)].map(([, name]) => name));
    if (packages.length === 0) expect([...loaded]).toEqual([]);
    else expect([...loaded]).toEqual(expect.arrayContaining(packages));
  },
);

// Each case starts the whole server module graph under tsx: seconds, more
// while the other suites run beside it
describe("the API's boot checks", { timeout: 60_000 }, () => {
  it("refuses to start without production's settings when NODE_ENV is unset", () => {
    const { status, output } = boot({});
    expect(status).toBe(1);
    expect(output).toMatch(/Missing required environment variables: .*JWT_SECRET/u);
    expect(output).toContain("refusing to start");
  });

  it("names every wrong setting at once", () => {
    const { status, output } = boot({ ...SETTINGS, API_URL: "", TRUST_PROXY: "true" });
    expect(status).toBe(1);
    expect(output).toContain("Missing required environment variables: API_URL — refusing to start");
    expect(output).toContain('not "true" — refusing to start');
  });

  it("refuses one half of a sign-in's two keys", () => {
    const { status, output } = boot({ ...SETTINGS, GITHUB_CLIENT_SECRET: "" });
    expect(status).toBe(1);
    expect(output).toContain(
      "GITHUB_CLIENT_SECRET is missing: GITHUB_CLIENT_ID is set — refusing to start",
    );
  });

  it("refuses one of the three settings for notifications without the others", () => {
    const { status, output } = boot({ ...SETTINGS, VAPID_PUBLIC_KEY: "a-key" });
    expect(status).toBe(1);
    expect(output).toContain(
      "VAPID_PRIVATE_KEY and VAPID_SUBJECT are missing: VAPID_PUBLIC_KEY is set — refusing to start",
    );
  });

  it("refuses a development sign-in under NODE_ENV staging, its settings all there", () => {
    const { status, output } = boot({
      ...SETTINGS,
      NODE_ENV: "staging",
      ENABLE_MOCK_OAUTH: "true",
    });
    expect(status).toBe(1);
    expect(output).toContain(
      "ENABLE_MOCK_OAUTH=true needs NODE_ENV=development (NODE_ENV is staging) — refusing to start",
    );
  });

  // ── quickdraw-experimental:start ──
  it("refuses keys for boards under NODE_ENV production, its settings all there", () => {
    const { status, output } = boot({ ...SETTINGS, NODE_ENV: "production", BOARD_KEYS: "on" });
    expect(status).toBe(1);
    expect(output).toContain(
      "BOARD_KEYS=on lets agents in with a key, which only a test site may do: it needs NODE_ENV=development (NODE_ENV is production) — refusing to start",
    );
  });
  // ── quickdraw-experimental:end ──

  it("refuses a default grant above Read under NODE_ENV production, its settings all there", () => {
    const { status, output } = boot({
      ...SETTINGS,
      NODE_ENV: "production",
      SERVICE_DEFAULT_ACCESS: "userService:Admin",
    });
    expect(status).toBe(1);
    expect(output).toContain("SERVICE_DEFAULT_ACCESS gives every signed-in user userService:Admin");
    expect(output).toContain("refusing to start");
  });

  it("refuses TRUST_PROXY=true, which would believe any client's address", () => {
    const { status, output } = boot({ NODE_ENV: "development", TRUST_PROXY: "true" });
    expect(status).toBe(1);
    expect(output).toContain('not "true" — refusing to start');
  });

  it("refuses a web app off localhost without API_URL, under NODE_ENV development too", () => {
    const { status, output } = boot({
      NODE_ENV: "development",
      CLIENT_URL: "https://app.example.com",
    });
    expect(status).toBe(1);
    expect(output).toContain("API_URL is required");
    expect(output).toContain("refusing to start");
  });

  it("refuses a share of traces that is not from 0 to 1, once traces are on", () => {
    const { status, output } = boot({
      NODE_ENV: "development",
      OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318",
      OTEL_TRACES_SAMPLER_ARG: "10%",
    });
    expect(status).toBe(1);
    expect(output).toContain('not "10%" — refusing to start');
  });

  it("refuses a limit for queries that it can't read", () => {
    const { status, output } = boot({ NODE_ENV: "development", DB_QUERY_TIMEOUT_MS: "20s" });
    expect(status).toBe(1);
    expect(output).toContain('not "20s" — refusing to start');
  });

  it("refuses an ENCRYPTION_KEY that is not 64 hex characters", () => {
    const { status, output } = boot({ NODE_ENV: "development", ENCRYPTION_KEY: "not-a-key" });
    expect(status).toBe(1);
    expect(output).toContain("ENCRYPTION_KEY must be 64 hex characters");
  });
});

describe("the MCP server's boot check", { timeout: 60_000 }, () => {
  it("refuses a default grant above Read under NODE_ENV production, on stderr alone", () => {
    const { status, stdout, stderr } = start(MCP_ENTRY, {
      ...SETTINGS,
      NODE_ENV: "production",
      SERVICE_DEFAULT_ACCESS: "userService:Admin",
    });
    expect(status).toBe(1);
    expect(stderr).toContain("SERVICE_DEFAULT_ACCESS gives every signed-in user userService:Admin");
    expect(stderr).toContain("refusing to start");
    // stdout carries the protocol
    expect(stdout).toBe("");
  });
});
