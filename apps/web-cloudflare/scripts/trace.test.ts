import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isCloudflareTrace } from "./trace.ts";

const SITE = "https://Your-Domain.com";
const TRACE =
  "fl=1f1\nh=your-domain.com\nip=192.0.2.1\nvisit_scheme=https\ncolo=LAX\ntls=TLSv1.3\n";

describe("whether an address leads through Cloudflare", () => {
  it.each<[string, string, boolean]>([
    ["Cloudflare's answer", TRACE, true],
    ["a host that sends its page for everything", "<!doctype html>\n<title>Books</title>\n", false],
    ["another site's", TRACE.replace("h=your", "h=not-your"), false],
    ["one without a data center", TRACE.replace("colo=LAX", "colo="), false],
    ["none", "", false],
  ])("%s", (_what, body, isThere) => {
    expect(isCloudflareTrace(body, SITE)).toBe(isThere);
    // As the workflow asks
    const script = resolve(import.meta.dirname, "trace.ts");
    const { status, stderr } = spawnSync(process.execPath, [script, SITE], {
      input: body,
      encoding: "utf8",
    });
    expect({ status, stderr }).toEqual({ status: isThere ? 0 : 1, stderr: "" });
  });
});
