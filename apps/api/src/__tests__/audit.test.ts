// scripts/audit.mjs, the dependency audit: which advisories a change answers
// for. On recorded output of `bun audit --json`, so no network.
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

interface Entry {
  package: string;
  id: string;
}
interface Result {
  open: Entry[];
  stale: Entry[];
  known: number;
}
interface AuditScript {
  parseAudit: (stdout: string) => Entry[];
  judge: (input: { head: Entry[]; base?: Entry[]; ignores: Entry[] }) => Result;
  toMarkdown: (result: Result) => string;
}

// A path, not an import TypeScript follows: the script is outside this package
const SCRIPT = resolve(process.cwd(), "../../scripts/audit.mjs");
const { parseAudit, judge, toMarkdown } = await vi.importActual<AuditScript>(SCRIPT);

const ESBUILD = {
  id: 1120680,
  url: "https://github.com/advisories/GHSA-g7r4-m6w7-qqqr",
  title: "esbuild allows arbitrary file read when running the development server on Windows",
  severity: "low",
  vulnerable_versions: ">=0.27.3 <0.28.1",
};
const ZOD = {
  id: 1243066,
  url: "https://github.com/advisories/GHSA-mrhx-c7xc-m3w5",
  title: "Zod can exhaust memory while validating oversized constrained collections",
  severity: "high",
  vulnerable_versions: "<4.6.6",
};
const esbuild = { package: "esbuild", id: "GHSA-g7r4-m6w7-qqqr" };
const zod = { package: "zod", id: "GHSA-mrhx-c7xc-m3w5" };

const none = parseAudit("{}\n");
const onlyEsbuild = parseAudit(JSON.stringify({ esbuild: [ESBUILD] }));
const both = parseAudit(JSON.stringify({ esbuild: [ESBUILD], zod: [ZOD] }));

describe("scripts/audit.mjs", () => {
  it("reads one advisory for each package and GHSA id", () => {
    expect(none).toEqual([]);
    expect(both).toMatchObject([esbuild, zod]);
    // the same advisory listed for two ranges of one package
    expect(parseAudit(JSON.stringify({ zod: [ZOD, { ...ZOD, id: 1 }] }))).toHaveLength(1);
  });

  it("refuses output that is no report: bun prints nothing without a network", () => {
    for (const output of ["", "ConnectionRefused: audit request failed", "null", "[]"]) {
      expect(() => parseAudit(output)).toThrow(/bun audit printed/);
    }
  });

  it("without a base, fails on every advisory that is not ignored", () => {
    expect(judge({ head: both, ignores: [] })).toMatchObject({ open: [esbuild, zod], stale: [] });
    expect(judge({ head: both, ignores: [esbuild] })).toMatchObject({ open: [zod], stale: [] });
    // the id alone is not enough: the entry names its package
    expect(judge({ head: onlyEsbuild, ignores: [{ ...esbuild, package: "vite" }] }).open).toEqual(
      onlyEsbuild,
    );
  });

  it("with a base, fails only on the advisories the change adds", () => {
    expect(judge({ head: both, base: onlyEsbuild, ignores: [] })).toMatchObject({
      open: [zod],
      known: 1,
    });
    expect(judge({ head: both, base: both, ignores: [] })).toMatchObject({ open: [], known: 2 });
    expect(judge({ head: both, base: none, ignores: [esbuild, zod] }).open).toEqual([]);
  });

  it("reports a stale ignore, with a base only to the change that cleared it", () => {
    const ignores = [esbuild, zod];
    expect(judge({ head: onlyEsbuild, ignores }).stale).toEqual([zod]);
    expect(judge({ head: onlyEsbuild, base: both, ignores }).stale).toEqual([zod]);
    expect(judge({ head: onlyEsbuild, base: onlyEsbuild, ignores }).stale).toEqual([]);
  });

  it("prints the findings as Markdown that mentions nobody, and nothing without findings", () => {
    expect(toMarkdown(judge({ head: none, ignores: [] }))).toBe("");
    const head = parseAudit(JSON.stringify({ zod: [{ ...ZOD, title: "a | b `@someone`" }] }));
    const report = toMarkdown(judge({ head, ignores: [esbuild] }));
    expect(report).toContain(
      `| \`zod\` | high | [GHSA-mrhx-c7xc-m3w5](${ZOD.url}) | \`a \\| b '@someone'\` |`,
    );
    expect(report).toContain("- `esbuild` GHSA-g7r4-m6w7-qqqr");
  });
});
