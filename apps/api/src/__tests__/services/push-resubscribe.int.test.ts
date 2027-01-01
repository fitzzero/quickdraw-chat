// What a service worker asks of the API, on the whole app: its own code, and the route by which it renews
// its push subscription. The cookie check goes by the origins that the sign-in allows (the web app's,
// TEST_WEB_ORIGIN). What else the routes refuse, the tests of quickdraw's push kit say.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { issueSession } from "@fitzzero/quickdraw-core/server/auth";
import { resetDatabase, seedTestUsers, testPrisma } from "@project/db/testing";
import { serveApp, TEST_WEB_ORIGIN, type ServedApp } from "../utils/auth.js";

const KEYS = { p256dh: "test-p256dh-key", auth: "test-auth-secret" };

let app: ServedApp;
let users: Awaited<ReturnType<typeof seedTestUsers>>;

// A server for each test, since the route takes 20 requests in a quarter of an hour
beforeEach(async () => {
  await resetDatabase();
  users = await seedTestUsers();
  app = await serveApp();
});
afterEach(async () => {
  await app.close();
});

it("gives the web app's pages, which have another origin, the code of their service worker", async () => {
  const response = await fetch(`${app.url}/api/push/sw.js`);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toMatch(/javascript/u);
  expect(response.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
  expect(await response.text()).toContain("pushsubscriptionchange");
});

describe("the renewal of a push subscription", () => {
  /** The renewal as a page or a service worker sends it, with the session cookie if there is one. */
  async function renew(
    token: string | null,
    endpoint: string,
    headers: Record<string, string>,
  ): Promise<Response> {
    return fetch(`${app.url}/api/push/resubscribe`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // plain HTTP: the cookie is `session` (`__Host-session` over HTTPS)
        ...(token === null ? {} : { Cookie: `session=${token}` }),
        ...headers,
      },
      body: JSON.stringify({ endpoint, keys: KEYS }),
    });
  }

  it("takes the session cookie the service worker sends, from the web app's origin", async () => {
    const { token } = await issueSession(app.keys, users.regular.id, { provider: "test" });

    const endpoint = "https://fcm.googleapis.com/fcm/send/from-cookie";
    const response = await renew(token, endpoint, { Origin: TEST_WEB_ORIGIN });
    expect(response.status).toBe(200);

    const row = await testPrisma.pushSubscription.findUnique({ where: { endpoint } });
    expect(row?.userId).toBe(users.regular.id);
  });

  it("refuses the session cookie from another site's page (403), writing nothing", async () => {
    const { token } = await issueSession(app.keys, users.regular.id, { provider: "test" });

    // a cross-site page's fetch (or form) carrying the user's cookie
    const endpoint = "https://fcm.googleapis.com/fcm/send/cross-site";
    const crossSite = await renew(token, endpoint, { Origin: "http://evil.example.com" });
    expect(crossSite.status).toBe(403);
    expect(await crossSite.json()).toMatchObject({ error: "FORBIDDEN" });
    // without an Origin, but saying another site sent it
    const flagged = await renew(token, endpoint, { "Sec-Fetch-Site": "cross-site" });
    expect(flagged.status).toBe(403);
    expect(await testPrisma.pushSubscription.count()).toBe(0);
  });

  it("refuses whoever has no session with 401", async () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/nobody";
    const response = await renew(null, endpoint, { Origin: TEST_WEB_ORIGIN });
    expect(response.status).toBe(401);
    expect(await testPrisma.pushSubscription.count()).toBe(0);
  });
});
