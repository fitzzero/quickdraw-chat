// A name for somebody new. User.name is unique, because people find each other
// by it, but whoever comes in brings the name they have elsewhere: "Alex", or
// "Alex#4821" when an Alex is here already. They can change it later.

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import type { Tracked } from "@fitzzero/quickdraw-core/prisma";
import type { PrismaClient } from "@project/db";

/** How many names are tried: the one asked for, then four with a tag. */
const NAME_ATTEMPTS = 5;

/** Prisma's unique-constraint violation: another row holds a value that may be there once. */
export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

/**
 * Runs `create` with `requested`, and while somebody has that name, again with
 * `#` and four random digits after it. Each try has to be a whole transaction
 * of its own, since PostgreSQL goes on with nothing in one where something was
 * refused: `create` opens it, and never runs inside one.
 *
 * A unique violation over anything but the name (an address, a provider's
 * account) is thrown as it is. `CONFLICT` when every name was taken.
 */
export async function withFreeName<T>(
  client: PrismaClient | Tracked<PrismaClient>,
  requested: string,
  create: (name: string) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < NAME_ATTEMPTS; attempt++) {
    const name =
      attempt === 0 ? requested : `${requested}#${1000 + Math.floor(Math.random() * 9000)}`;
    try {
      return await create(name);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // what was taken? The error does not say it the same way with every adapter
      const holder = await client.user.findUnique({ where: { name }, select: { id: true } });
      if (holder === null) throw error;
    }
  }
  throw new QuickdrawError("CONFLICT", "name_taken");
}
