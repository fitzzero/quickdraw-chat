/** Who calls at a board, and what becomes of an agent's call before and after it does something there. */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import type { BaseContext } from "@fitzzero/quickdraw-core/server";
import { AGENT, boardContract } from "@project/shared";
import { z } from "zod";
import { isStillWelcome } from "../../auth/board-keys.js";
import type { AppPrincipal } from "../../quickdraw.js";
import type { Agents, Visitor } from "./agents.js";
import { type Db, notEntered, type OpenBoard } from "./open-board.js";
import { boards } from "./rooms.js";
import type { AskAgain, Caller } from "./turns.js";
import { ABOUT_BOARDS, calledBy } from "./whose.js";

/** Who somebody is to the others at a board. An agent is named after the person it works for. */
export function whoIs({ userId, kind }: AppPrincipal, person: string | null | undefined) {
  // Here as well, since a name from Google, Discord or GitHub never came through the contract
  const name = calledBy(person);
  if (kind === "user") return { id: userId, name };
  return { id: userId, name: `${name}'s agent`, isAgent: true as const };
}

/** A call of an agent. */
type Call = Pick<BaseContext, "access" | "signal"> & { readonly principal: AppPrincipal };

/** An open board, as long as it's this server's. One that stops has none any more. */
export function boardAt(id: string): OpenBoard {
  const board = boards().at(id);
  if (board === undefined) {
    throw new QuickdrawError("CONFLICT", "The server stops. It may be back in a moment");
  }
  board.hasToBeOurs();
  return board;
}

/** The board that a page has entered. A page that hasn't, or not on this server, does so now. */
export const pageBoard = (id: string): OpenBoard => boards().at(id) ?? notEntered();

/** Opens a board for somebody who is mostly there already. */
export async function opens(id: string, by: Caller, askAgain: AskAgain): Promise<OpenBoard> {
  // ── quickdraw-game:start ──
  if (boards().at(id) === undefined) await boards().nameOf(by.principal.userId);
  // ── quickdraw-game:end ──
  return boards().load(id, by, askAgain);
}

/** The board, for somebody who hears it and hasn't entered it. When it takes a while to open, they have to do that first. */
export function openFor(id: string, principal: AppPrincipal | null): Promise<OpenBoard> {
  // A stream asks only once whether somebody may hear it, when it begins
  return principal === null ? notEntered() : opens(id, { principal }, notEntered);
}

const listSchema = z.array(z.object({ userId: z.string(), level: z.string() }));
/** Whoever may draw on a board that is shared with them, by its access list. */
const drawersIn = (acl: unknown): string[] =>
  (listSchema.safeParse(acl).data ?? []).flatMap(({ userId, level }) =>
    level === "Moderate" || level === "Admin" ? [userId] : [],
  );

/** What somebody may do on a board. */
type Level = "Read" | "Moderate";

/** An agent comes to a board: who it is there, and what the board is called. It needs this level for what it does then. */
export async function comes(id: string, agent: string, call: Call, db: Db, level: Level = "Read") {
  const { principal, access } = call;
  const person = calledBy(await boards().nameOf(principal.userId));
  // All else is asked after that, since the board can take a while to open
  await boards().load(id, call, () => askAgain(id, level, call, db));
  const [{ title, ownerId, acl }, canDraw] = await Promise.all([
    db.board.findUniqueOrThrow({
      where: { id },
      select: { title: true, ownerId: true, acl: true },
    }),
    access.can(boardContract, id, "Moderate"),
  ]);
  // With its person in its name, nobody can take the one of somebody else's
  const name = `${AGENT}${principal.userId}:${agent}`;
  const { key } = principal.claims ?? {};
  const visitor: Visitor = {
    name,
    who: whoIs(principal, person),
    ...{ person, canDraw },
    key: typeof key === "string" ? key : undefined,
  };
  const board = boardAt(id);
  board.knows([ownerId, ...(canDraw ? [principal.userId] : []), ...drawersIn(acl)]);
  return { board, title, visitor };
}

/** After a wait, somebody may have changed a person's level, */
export async function stillMay(
  id: string,
  level: Level,
  { access }: Pick<Call, "access">,
): Promise<void> {
  if (await access.can(boardContract, id, level)) return;
  throw new QuickdrawError("FORBIDDEN", "You may not do that here any more");
}
/** or taken an agent's key back. */
export async function askAgain(id: string, level: Level, call: Call, db: Db): Promise<void> {
  if (!(await isStillWelcome(call.principal, db))) {
    throw new QuickdrawError("UNAUTHENTICATED", "This key was taken back");
  }
  await stillMay(id, level, call);
}

/** Says something at a board as an agent. */
export async function says<Told extends { readonly says: string }>(
  { id, agent }: { readonly id: string; readonly agent: string },
  call: Call,
  db: Db,
  say: (agents: Agents, visitor: Visitor) => Promise<Told>,
): Promise<Told> {
  const { board, visitor } = await comes(id, agent, call, db);
  const again = (): Promise<void> => askAgain(id, "Read", call, db);
  return heard(await boards().say(call, () => say(board.agents, visitor), again));
}

/** What an agent hears of a board. Above that stands what it's for. */
export const heard = <Told extends { readonly says: string }>(told: Told): Told =>
  told.says === "" ? told : { ...told, says: `${ABOUT_BOARDS}\n${told.says}` };

/** An agent draws or asks, once the server has time for its person again. */
export async function draws<Told extends { readonly says: string }>(
  { id, agent }: { readonly id: string; readonly agent: string },
  call: Call,
  db: Db,
  draw: (agents: Agents, visitor: Visitor) => Told,
): Promise<Told> {
  const { visitor } = await comes(id, agent, call, db, "Moderate");
  return boards().inTurn(
    call,
    () => heard(draw(boardAt(id).agents, visitor)),
    async () => {
      await askAgain(id, "Moderate", call, db);
      await boardAt(id).lookAfterRest();
    },
  );
}
