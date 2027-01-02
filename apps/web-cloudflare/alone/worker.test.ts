// What no browser test sees: they ask at `localhost`, where plain http is fine, and a page that the Worker doesn't see
// first looks the same there.
import { resolve } from "node:path";
import { DOCUMENTS, PAGES } from "@project/web-experimental/ours";
import { describe, expect, it } from "vitest";
import { unstable_readConfig as readConfig } from "wrangler";
import worker from "./worker.ts";

const { run_worker_first: first } =
  readConfig({ config: resolve(import.meta.dirname, "wrangler.jsonc") }).assets ?? {};
const rules = Array.isArray(first) ? first : [];
/** Whether the Worker sees this address first. A rule with `*` at its end counts for all that begins with the rest. */
const isFirst = (address: string): boolean =>
  rules.some((rule) =>
    rule.endsWith("*") ? address.startsWith(rule.slice(0, -1)) : address === rule,
  );

describe("the Worker sees first", () => {
  it.each(Object.keys({ ...PAGES, ...DOCUMENTS }))("the page at %s", (address) => {
    expect(isFirst(address.replaceAll(/\[\w+\]/gu, "any"))).toBe(true);
  });

  it.each(["/sw.js", "/favicon.ico", "/_ui/chunks/pages-AB12.js"])("no file: %s", (address) => {
    expect(isFirst(address)).toBe(false);
  });

  // Cloudflare then asks the files alone, and a browser would keep for a year that a script isn't there
  it("what a rule names, and never all but that", () => {
    expect(rules.filter((rule) => rule.startsWith("!"))).toEqual([]);
  });
});

it("leads plain http on to the same address with https", async () => {
  const nobody = { fetch: () => Promise.reject(new Error("It asks for a file")) };
  const answer = await worker.fetch(new Request("http://app.example.com/chats/7?from=mail"), {
    ASSETS: nobody,
  });
  expect(answer.status).toBe(308);
  expect(answer.headers.get("location")).toBe("https://app.example.com/chats/7?from=mail");
});
