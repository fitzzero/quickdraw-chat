// The app's own user records for sign-in: `onLogin` finds or creates the user
// a provider's profile stands for (and its Account row, tokens encrypted at
// rest), and the mock provider's picker lists the seeded demo users. Written
// through the tracked client, in the caller's unit of work (`qd.run`): a
// returning user's sign-in may change their row (an address their provider
// now verifies), and the screens showing that user hear it.

import { encrypt } from "@fitzzero/quickdraw-core/server";
import type { Tracked } from "@fitzzero/quickdraw-core/prisma";
import type { AuthProfile, MockOAuthUser } from "@fitzzero/quickdraw-core/server/auth";
import type { PrismaClient } from "@project/db";
import { logger } from "../utils/logger.js";
import { safeImageUrl } from "../utils/safe-image-url.js";
import { isUniqueViolation, withFreeName } from "./free-name.js";

/**
 * Encrypt an OAuth token for at-rest storage when ENCRYPTION_KEY is
 * configured; store plaintext otherwise (local dev without a key).
 */
function maybeEncrypt(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  const key = process.env.ENCRYPTION_KEY;
  return key !== undefined && key !== "" ? encrypt(value) : value;
}

/** A provider's profile, as the sign-in routes (the kit's and the app's own) report it. */
export type SignInProfile = Pick<
  AuthProfile,
  "providerAccountId" | "email" | "emailVerified" | "name" | "image" | "tokens"
>;

/** A provider's tokens as an Account row stores them. */
function storedTokens(tokens: SignInProfile["tokens"]) {
  const expiresIn = tokens.expires_in ?? 0;
  return {
    accessToken: maybeEncrypt(tokens.access_token),
    refreshToken: maybeEncrypt(tokens.refresh_token),
    expiresAt: expiresIn === 0 ? null : Math.floor(Date.now() / 1000) + expiresIn,
    tokenType: tokens.token_type,
    scope: tokens.scope,
  };
}

/**
 * The address a user gets when their provider verified none:
 * `<providerAccountId>@<provider>.local`. No provider verifies a `.local`
 * address, so it never links another sign-in or matches ADMIN_EMAILS.
 */
function placeholderEmail(providerAccountId: string, provider: string): string {
  return `${providerAccountId}@${provider}.local`;
}

interface KnownUser {
  readonly id: string;
  readonly email: string;
  readonly emailVerified: boolean;
}

/**
 * A known user signs in again: when their provider now verifies an address
 * for them, record it. Their stored address is marked verified; the
 * placeholder this account was given is replaced by the verified address,
 * unless another user holds it. Never marks anything unverified.
 */
async function recordVerifiedEmail(
  client: Tracked<PrismaClient>,
  user: KnownUser,
  verified: string | null,
  placeholder: string,
): Promise<void> {
  if (verified === null || (user.emailVerified && user.email === verified)) return;
  if (user.email === verified) {
    await client.user.update({
      where: { id: user.id },
      data: { emailVerified: true },
      select: { id: true },
    });
    return;
  }
  if (user.email !== placeholder) return;
  try {
    await client.user.update({
      where: { id: user.id },
      data: { email: verified, emailVerified: true },
      select: { id: true },
    });
  } catch (error) {
    // another user holds the verified address: the placeholder stays
    if (!isUniqueViolation(error)) throw error;
  }
}

/**
 * Finds or creates the user `profile` signs in, and stores the provider's
 * tokens on its Account row; returns the user's id, or `null` to refuse.
 *
 * - A known provider account signs its user in (and records an address its
 *   provider now verifies, see `recordVerifiedEmail`).
 * - An address the provider did not verify is never stored, linked or
 *   matched against ADMIN_EMAILS (anyone can type someone else's): the new
 *   user gets `placeholderEmail` instead.
 * - A verified address links the user who holds it (a seeded or
 *   pre-provisioned user, or one adding a second provider), unless someone
 *   signed in to that user before without a provider verifying the address
 *   (any address was stored before 5.0): then the sign-in is refused, as
 *   linking could hand it that account. Otherwise a user is created with
 *   the address, verified.
 * - A new user whose name somebody has gets one of their own for the
 *   beginning (`withFreeName`). No later sign-in touches a name.
 * - Somebody new who signs in twice in the same moment (two tabs) is one
 *   user: the sign-in that comes second is refused the address or the
 *   account, begins once more, and finds what the first one stored.
 */
export async function upsertOAuthUser(
  client: Tracked<PrismaClient>,
  profile: SignInProfile,
  provider: string,
): Promise<string | null> {
  try {
    return await findOrCreateUser(client, profile, provider);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return findOrCreateUser(client, profile, provider);
  }
}

/** One go of `upsertOAuthUser`: a unique violation when another sign-in was faster. */
async function findOrCreateUser(
  client: Tracked<PrismaClient>,
  profile: SignInProfile,
  provider: string,
): Promise<string | null> {
  const { providerAccountId, tokens } = profile;
  const stored = storedTokens(tokens);
  // The address this sign-in may use for the user: one its provider verified
  const address = profile.email ?? "";
  const verified = profile.emailVerified && address !== "" ? address : null;
  const placeholder = placeholderEmail(providerAccountId, provider);

  const existing = await client.user.findFirst({
    where: { accounts: { some: { provider, providerAccountId } } },
    select: { id: true, email: true, emailVerified: true },
  });
  if (existing) {
    await client.account.updateMany({
      // this sign-in's account alone: the user may hold others with the provider
      where: { provider, providerAccountId },
      // a refresh token or scope the provider leaves out keeps the stored one
      data: { ...stored, refreshToken: stored.refreshToken ?? undefined },
    });
    await recordVerifiedEmail(client, existing, verified, placeholder);
    logger.info(`Updated ${provider} tokens`, { userId: existing.id });
    return existing.id;
  }

  const account = { provider, providerAccountId, ...stored };
  // The user, then its account, in one transaction: each through its own
  // delegate, since a nested create is not tracked. quickdraw reloads the
  // grants of a user a tracked write creates when the unit of work flushes
  // (the grants loader's read; an ADMIN_EMAILS user's bootstrap grants are
  // stored then, not at their first connection)
  const createNamed = (name: string | null, email: string, emailVerified: boolean) =>
    client.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { name, image: safeImageUrl(profile.image), email, emailVerified },
        select: { id: true },
      });
      await tx.account.create({ data: { ...account, userId: created.id }, select: { id: true } });
      return created;
    });
  // Without a name there is none to be taken
  const createUser = (email: string, emailVerified: boolean) =>
    profile.name === null
      ? createNamed(null, email, emailVerified)
      : withFreeName(client, profile.name, (name) => createNamed(name, email, emailVerified));

  if (verified === null) {
    const created = await createUser(placeholder, false);
    logger.info(`Created new user via ${provider} sign-in, without a verified email`, {
      userId: created.id,
    });
    return created.id;
  }

  const byEmail = await client.user.findUnique({
    where: { email: verified },
    select: { id: true, emailVerified: true, accounts: { select: { id: true }, take: 1 } },
  });
  if (byEmail) {
    if (!byEmail.emailVerified && byEmail.accounts.length > 0) {
      logger.warn(
        `Refused ${provider} sign-in: its verified email is held by a user no provider verified it for`,
        { userId: byEmail.id },
      );
      return null;
    }
    await client.account.create({ data: { ...account, userId: byEmail.id }, select: { id: true } });
    if (!byEmail.emailVerified) {
      await client.user.update({
        where: { id: byEmail.id },
        data: { emailVerified: true },
        select: { id: true },
      });
    }
    logger.info(`Linked ${provider} account to existing user`, { userId: byEmail.id });
    return byEmail.id;
  }

  const created = await createUser(verified, true);
  logger.info(`Created new user via ${provider} sign-in`, { userId: created.id });
  return created.id;
}

/** The seeded users the mock sign-in picker offers (`bun run db:seed`). */
export async function listMockUsers(prisma: PrismaClient): Promise<MockOAuthUser[]> {
  const users = await prisma.user.findMany({
    take: 20,
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, name: true, image: true },
  });
  return users.map((user) => ({
    id: user.id,
    email: user.email,
    name: user.name ?? user.email,
    picture: user.image,
  }));
}
