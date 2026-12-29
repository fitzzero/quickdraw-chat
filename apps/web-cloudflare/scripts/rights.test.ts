// What the deploy says to a token that lacks something. The server below answers as Cloudflare's API does.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { lackingIn, lookAtRights } from "./rights.ts";

type Said = readonly [status: number, result: unknown, code?: number];
const DENIED: Said = [403, null, 10_000];
const DOMAIN = [{ id: "zone-1", name: "books.test" }];
/** What a token with all rights hears. */
const ALL: Readonly<Record<string, Said>> = {
  "/accounts/one/workers/subdomain": [200, { subdomain: "ada" }],
  "/zones?name=app.books.test&account.id=one": [200, []],
  "/zones?name=books.test&account.id=one": [200, DOMAIN],
  "/zones/zone-1/workers/routes": [200, [{ pattern: "books.test/*", script: "another" }]],
};
let says: Record<string, Said>;
let cloudflare: Server;

beforeAll(async () => {
  cloudflare = createServer(({ url = "", headers }, answer) => {
    const known = headers.authorization === "Bearer secret" ? says[url] : undefined;
    const [status, result, code] = known ?? [404, null, 7003];
    const errors = code === undefined ? [] : [{ code, message: "Some words" }];
    answer.writeHead(status, { "content-type": "application/json" });
    answer.end(JSON.stringify({ success: errors.length === 0, errors, result }));
  });
  await new Promise<void>((done) => {
    cloudflare.listen(0, "127.0.0.1", done);
  });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a server listening on TCP has an AddressInfo
  const { port } = cloudflare.address() as AddressInfo;
  process.env.CLOUDFLARE_API_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.CLOUDFLARE_API_TOKEN = "secret";
});
afterAll(() => cloudflare.close());
beforeEach(() => {
  says = { ...ALL };
});

describe("before the deploy", () => {
  const look = (host = "app.books.test") => lookAtRights("one", "books-web", host);

  it("lets a token go on that may do everything, also when it has deployed before", async () => {
    expect(await look()).toEqual({ missing: [], unknown: [] });
    says["/zones/zone-1/workers/routes"] = [
      200,
      [
        { pattern: "app.books.test/*", script: "books-web" },
        { pattern: "https://app.books.test/shop/*", script: "books-web" },
        { pattern: "app.books.test/help/*" },
      ],
    ];
    expect(await look()).toEqual({ missing: [], unknown: [] });
  });

  it.each<[string, Record<string, Said>, RegExp]>([
    [
      "the Workers",
      { "/accounts/one/workers/subdomain": DENIED },
      /lacks "Account → Workers Scripts → Edit"/,
    ],
    [
      "the domain's routes",
      { "/zones/zone-1/workers/routes": DENIED },
      /lacks "Zone → Workers Routes → Edit" for books\.test/,
    ],
    [
      "the domain",
      { "/zones?name=books.test&account.id=one": [200, []] },
      /sees no domain for app\.books\.test.+"Zone → Workers Routes → Edit"/,
    ],
    [
      "any domain",
      { "/zones?name=app.books.test&account.id=one": DENIED },
      /lacks "Zone → Workers Routes → Edit" for app\.books\.test/,
    ],
    [
      "an account with a name at workers.dev",
      { "/accounts/one/workers/subdomain": [404, null, 10_007] },
      /no name at workers\.dev yet/,
    ],
    [
      "a name of its own, or an old route taken away",
      {
        "/zones/zone-1/workers/routes": [
          200,
          [
            { pattern: "app.books.test/*", script: "books-web" },
            { pattern: "other.books.test/*", script: "books-web" },
          ],
        ],
      },
      /"books-web" already answers at other\.books\.test\/\*, .+ a name of its own.+ take the old route away/,
    ],
    [
      "a free route",
      {
        "/zones/zone-1/workers/routes": [200, [{ pattern: "app.books.test/*", script: "shop" }]],
      },
      /Another Worker, "shop", has the route app\.books\.test\/\*/,
    ],
  ])("says what is missing: %s", async (_what, said, words) => {
    Object.assign(says, said);
    const { missing, unknown } = await look();
    expect(missing).toEqual([expect.stringMatching(words)]);
    expect(unknown).toEqual([]);
  });

  it("says all that is missing at once", async () => {
    says["/accounts/one/workers/subdomain"] = [404, null, 10_007];
    says["/zones/zone-1/workers/routes"] = DENIED;
    expect((await look()).missing).toHaveLength(2);
  });

  it("takes a token for an old or a broken one that may do nothing at all", async () => {
    says["/accounts/one/workers/subdomain"] = DENIED;
    says["/zones?name=app.books.test&account.id=one"] = [403, null, 9109];
    expect((await look()).missing).toEqual([expect.stringMatching(/expired, or is it cut off\?/)]);
  });

  it("stops nobody because Cloudflare has a bad moment", async () => {
    says["/accounts/one/workers/subdomain"] = [500, null, 10_013];
    says["/zones/zone-1/workers/routes"] = [500, null, 10_013];
    const { missing, unknown } = await look();
    expect(missing).toEqual([]);
    expect(unknown).toEqual([
      "Workers Scripts: Some words (10013)",
      "Workers Routes: Some words (10013)",
    ]);
  });
});

describe("in the middle of the deploy", () => {
  const failed = (path: string, why: string): string =>
    `\u001B[31m✘ \u001B[41;97mERROR\u001B[0m A request to the Cloudflare API (${path}) failed.\u001B[0m\n\n  ${why}\n`;
  const SCRIPT = "/accounts/one/workers/scripts/books-web";

  it.each([
    [`${SCRIPT}/assets-upload-session`, "Account → Workers Scripts → Edit"],
    [`${SCRIPT}/routes`, "Zone → Workers Routes → Edit"],
    ["/zones/zone-1/workers/routes", "Zone → Workers Routes → Edit"],
    ["/zones?name=books.test", "Zone → Workers Routes → Edit"],
    ["/accounts/one", "Account → Account Settings → Read"],
  ])("knows the right for %s", (path, right) => {
    const said = lackingIn(`Uploaded\n${failed(path, "Authentication error [code: 10000]")}`);
    expect(said).toBe(`The token in CLOUDFLARE_API_TOKEN lacks "${right}".`);
  });

  it("reads it out of wrangler's list, too", () => {
    const list = [
      'Trigger configuration for "books-web" was only partially updated:',
      "    Routes:",
      "      - A request to the Cloudflare API (/zones/zone-1/workers/routes) failed.",
      "        - Authentication error [code: 10000]",
    ].join("\n");
    expect(lackingIn(list)).toContain("Workers Routes");
  });

  it("blames no right for anything else", () => {
    expect(lackingIn(failed(SCRIPT, "Your Worker is too large [code: 10027]"))).toBeUndefined();
    expect(lackingIn("Could not resolve ./worker.js")).toBeUndefined();
  });
});
