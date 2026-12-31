// Guest sign-in (the game's anonymous play): the auth routes kit's guest
// provider over the app's createUser. Deleted with the game by
// scripts/strip-game.mjs.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { z } from "zod";
import { liveSession } from "@fitzzero/quickdraw-core/server/auth";
import { testPrisma, resetDatabase } from "@project/db/testing";
import { serveApp, TEST_WEB_ORIGIN, type ServedApp } from "../utils/auth.js";

/** The guest route's answer: the user, the name it got, and the session's token. */
const guestSchema = z.object({ userId: z.string(), name: z.string(), token: z.string() });

let app: ServedApp;

beforeAll(async () => {
  app = await serveApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase();
});

async function createGuest(name: string): Promise<Response> {
  return fetch(`${app.url}/auth/guest`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: TEST_WEB_ORIGIN },
    body: JSON.stringify({ name }),
  });
}

/** The session token a response's Set-Cookie carries. */
function cookieToken(response: Response): string {
  const cookie = response.headers.get("set-cookie") ?? "";
  const token = /(?:^|;\s*|,\s*)(?:__Host-)?session=([^;]+)/.exec(cookie)?.[1];
  if (token === undefined || token === "") throw new Error(`no session cookie in ${cookie}`);
  return token;
}

describe("Guest auth", () => {
  it("creates a guest user and signs it in with a session cookie", async () => {
    const response = await createGuest("Wandering Snek");
    expect(response.status).toBe(200);
    const body = guestSchema.parse(await response.json());
    expect(body.name).toBe("Wandering Snek");

    const user = await testPrisma.user.findUniqueOrThrow({
      where: { id: body.userId },
      select: { isGuest: true, name: true, email: true },
    });
    expect(user).toMatchObject({ isGuest: true, name: "Wandering Snek" });
    expect(user.email).toMatch(/@guest\.local$/);

    // The cookie names a live session of the guest, stored with its provider
    const session = await liveSession(app.keys, cookieToken(response));
    expect(session?.userId).toBe(body.userId);
    const stored = await testPrisma.session.findUniqueOrThrow({ where: { id: session?.id ?? "" } });
    expect(stored.provider).toBe("guest");

    // The body carries the same session's token, for clients without cookies
    expect((await liveSession(app.keys, body.token))?.id).toBe(session?.id);
  });

  it("uniquifies colliding names with a numeric tag", async () => {
    expect((await createGuest("Snek")).status).toBe(200);
    const second = await createGuest("Snek");
    expect(second.status).toBe(200);
    // the route answers the name the guest got
    const { userId, name } = guestSchema.parse(await second.json());
    expect(name).toMatch(/^Snek#\d{4}$/);
    const user = await testPrisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.name).toBe(name);
  });

  it("refuses invalid names with VALIDATION (422)", async () => {
    for (const name of ["   ", "<script>alert(1)</script>", "x".repeat(50)]) {
      const response = await createGuest(name);
      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({ error: "VALIDATION" });
    }
    expect(await testPrisma.user.count()).toBe(0);
  });
});
