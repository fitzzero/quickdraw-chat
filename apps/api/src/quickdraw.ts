import { initQuickdraw, type Principal } from "@fitzzero/quickdraw-core/server";
import type { contracts } from "@project/shared";
import type { db } from "./db.js";

/** Every kind of principal there is. A service admits the first two, unless it names others. */
const KINDS = [
  "user",
  "agent",
  // ── quickdraw-experimental:start ──
  // An agent with a key for boards, which opens nothing else (services/board/keys.ts)
  "board-agent",
  // ── quickdraw-experimental:end ──
] as const;

/**
 * Who calls: a signed-in person (`"user"`: a session or development
 * credentials), or an agent acting for one (`"agent"`: the MCP server).
 * ── quickdraw-game:start ──
 * A guest of the game is a person too.
 * ── quickdraw-game:end ──
 * Every principal carries its kind: one without a kind is refused everywhere.
 */
export interface AppPrincipal extends Principal {
  readonly kind: (typeof KINDS)[number];
}

/**
 * A signed-in person's principal, as every sign-in builds it: `socketAuth`'s
 * and `requireSession`'s `loadPrincipal`, and development credentials. It
 * carries no grants, so the server loads them (`auth.loadServiceAccess`).
 */
export function userPrincipal(userId: string): AppPrincipal {
  return { userId, kind: "user" };
}

/** An agent acting for the user `userId`: the MCP server's caller. */
export function agentPrincipal(userId: string): AppPrincipal {
  return { userId, kind: "agent" };
}

// The app's quickdraw instance and its types, stated once: the tracked
// database client, the principal and the contracts. Every service, handler
// and caller is typed from them; import `qd` from here, never call
// initQuickdraw again.
export type AppTypes = {
  readonly db: typeof db;
  readonly principal: AppPrincipal;
  readonly contracts: typeof contracts;
};

// Both kinds may call a service that names no kinds of its own, unless a
// service or a method narrows them (`kinds: ["user"]` where only a person
// acts: an agent acting for one is refused there, whatever its grants).
// A machine kind ("runner", "cluster") goes in `kinds` and stays out of
// `defaultKinds`: every service is closed to it until one names it.
export const qd = initQuickdraw<AppTypes>({
  kinds: KINDS,
  defaultKinds: ["user", "agent"],
});
