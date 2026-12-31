/**
 * The app's sign-in over the test database: the whole app as `index.ts` starts
 * it (`serveApp`), where its sessions are (`TEST_KEYS`), and a provider's
 * sign-in made as the routes make it (`signIn`).
 */

import { once } from "node:events";
import {
  prismaSessions,
  upsertOAuthUser,
  type AuthProfile,
  type OAuthTokenResponse,
  type SessionKeys,
} from "@fitzzero/quickdraw-core/server/auth";
import { testDatabase, testDb, testPrisma } from "@project/db/testing";
import { app } from "../../app.js";
import { qd, type AppPrincipal } from "../../quickdraw.js";

/** Signs the test sessions' JWTs. setup.ts puts it into JWT_SECRET. */
export const TEST_JWT_SECRET = "test-jwt-secret-of-at-least-32-characters";

/** The web app's origin in the tests. */
export const TEST_WEB_ORIGIN = "http://localhost:3000";

/** Where the app's sessions are, and their secret: what its sign-in has, too. */
export const TEST_KEYS: SessionKeys = {
  sessions: prismaSessions(testPrisma),
  jwtSecret: TEST_JWT_SECRET,
};

/**
 * The app with its real sign-in and all of its routes, on a free port. It reads
 * the environment as it is now. For a test of a service alone, `startTestApp`
 * (app.ts) takes any principal without a sign-in.
 */
export async function serveApp() {
  const built = await app.build({ database: testDatabase });
  const { httpServer, dispatcher } = built.server;
  httpServer.listen(0, "127.0.0.1");
  await once(httpServer, "listening");
  const address = httpServer.address();
  if (address === null || typeof address === "string") throw new Error("expected a TCP port");
  return {
    ...built,
    url: `http://127.0.0.1:${String(address.port)}`,
    /** Calls the services as somebody, past the transports. */
    as: (principal: AppPrincipal) => dispatcher.caller(principal),
  };
}
export type ServedApp = Awaited<ReturnType<typeof serveApp>>;

/** Who signs in, as a provider's sign-in reports it. */
export type SignInProfile = Omit<AuthProfile, "raw">;

const SIGN_IN_TOKENS: OAuthTokenResponse = { access_token: "access", token_type: "Bearer" };

/** A provider's profile for a sign-in, without a name or an image. */
export function signInProfile(
  providerAccountId: string,
  email: string | null,
  emailVerified: boolean,
): SignInProfile {
  return {
    providerAccountId,
    email,
    emailVerified,
    name: null,
    image: null,
    tokens: SIGN_IN_TOKENS,
  };
}

/**
 * A sign-in as the routes make one: through the tracked test client, in a unit
 * of work of its own, so its writes reach the test app's subscribers. The user's
 * id, or `null` for a refused sign-in.
 */
export function signIn(profile: SignInProfile, provider: string): Promise<string | null> {
  return qd.run(() => upsertOAuthUser(testDb, profile, provider));
}
