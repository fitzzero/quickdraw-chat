import type { AccessLevel } from "@project/shared";
import { testPrisma } from "@project/db/testing";

let userCounter = 0;

export interface TestUserOverrides {
  email?: string;
  /** Whether a sign-in provider verified the email: false, as for a row nobody signed in to. */
  emailVerified?: boolean;
  name?: string;
  // ── quickdraw-game:start ──
  isGuest?: boolean;
  // ── quickdraw-game:end ──
  serviceAccess?: Record<string, AccessLevel>;
}

/**
 * Create a user with a unique email. Default access mirrors a fresh sign-up
 * (no explicit grants — SERVICE_DEFAULT_ACCESS applies at connection time).
 */
export async function createTestUser(
  overrides: TestUserOverrides = {},
): Promise<{ id: string; email: string; name: string | null }> {
  userCounter += 1;
  return testPrisma.user.create({
    data: {
      email: overrides.email ?? `factory-user-${userCounter}@test.com`,
      emailVerified: overrides.emailVerified ?? false,
      name: overrides.name ?? `Factory User ${userCounter}`,
      // ── quickdraw-game:start ──
      isGuest: overrides.isGuest ?? false,
      // ── quickdraw-game:end ──
      ...(overrides.serviceAccess && { serviceAccess: overrides.serviceAccess }),
    },
    select: { id: true, email: true, name: true },
  });
}
