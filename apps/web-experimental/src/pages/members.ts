// Who's in a chat, live from the server, and what somebody may do there. It knows no page, so a test
// runs it against the real server. What it says about rights only decides which buttons one sees: the
// server looks at every call by itself.
import type { AccessLevel } from "@fitzzero/quickdraw-core";
import {
  type QuickdrawConnection,
  callData,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import { type ChatMemberDTO, chatContract, isAccessLevel } from "@project/shared";
import { People } from "../people";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return typeof value === "string" || value === null;
}

function parseMember(value: unknown): ChatMemberDTO {
  if (isRecord(value) && isRecord(value.user)) {
    const { id, userId, level, user } = value;
    const { id: profileId, name, image } = user;
    if (
      typeof id === "string" &&
      typeof userId === "string" &&
      isAccessLevel(level) &&
      typeof profileId === "string" &&
      isNullableString(name) &&
      isNullableString(image)
    ) {
      return { id, userId, level, user: { id: profileId, name, image } };
    }
  }
  throw new TypeError("Expected a chat member { id, userId, level, user }");
}

function parseMemberUpdate(value: unknown): {
  readonly chatId: string;
  readonly members: readonly ChatMemberDTO[];
} {
  if (isRecord(value) && typeof value.chatId === "string" && Array.isArray(value.members)) {
    return { chatId: value.chatId, members: value.members.map(parseMember) };
  }
  throw new TypeError("Expected a memberUpdate event { chatId, members }");
}

export interface Member {
  /** The person's. */
  readonly id: string;
  readonly name: string;
  readonly face: string | null;
  readonly level: AccessLevel;
  /** I may take them out of the chat. */
  readonly canGo: boolean;
}
/** Nothing of it is there at first. What is there stays when a later answer fails, beside the reason. */
export interface Company {
  readonly members?: readonly Member[];
  /** I may give the chat another name, and invite somebody. */
  readonly canChange: boolean;
  /** I may delete it. */
  readonly canDelete: boolean;
  readonly error?: unknown;
}

const LEVELS: readonly AccessLevel[] = ["Public", "Read", "Moderate", "Admin"];
const rank = (level: AccessLevel | undefined): number =>
  level === undefined ? -1 : LEVELS.indexOf(level);

/**
 * The server tells a connection only of that chat whose members it has asked for last. So these are the
 * ones that somebody looks at right now.
 */
const seen = new WeakMap<QuickdrawConnection, LiveMembers>();

/**
 * Who's in one chat. They're live from each `start` until `rest`. What is there by then stays for the next
 * time, until the server has answered again. After `end`, `show` hears nothing any more.
 */
export class LiveMembers {
  private readonly people: People;
  private stops: readonly (() => void)[] = [];
  private isOver = false;
  private all: readonly ChatMemberDTO[] | undefined;
  private error: unknown;
  /** Counts what the server has told by itself. What it tells while a question is on its way is newer. */
  private told = 0;

  constructor(
    private readonly connection: QuickdrawConnection,
    private readonly at: { readonly id: string; readonly me: string },
    private readonly show: (company: Company) => void,
  ) {
    this.people = new People(liveStoreOf(connection), this.tell);
  }

  /** It says at once what is there. So whoever makes one has it already by then. */
  public start(): void {
    seen.set(this.connection, this);
    this.error = undefined;
    const { name } = chatContract;
    this.stops = [
      liveStoreOf(this.connection).events.on(name, "memberUpdate", (said) => {
        const { chatId, members } = parseMemberUpdate(said);
        if (chatId !== this.at.id) return;
        this.told += 1;
        this.take(members);
      }),
      // Whoever asks hears of every change from then on, on this connection. It says so at once when
      // there is one
      this.connection.onHello(this.again),
    ];
    this.tell();
  }

  /** Asks for them again. Only whoever is seen does that by itself, or the others would take its place. */
  public readonly again = (): void => {
    void this.ask().then(() => {
      // Somebody has gone on to another chat meanwhile, and the server may have heard of that first
      const now = seen.get(this.connection);
      if (now !== this) now?.again();
    });
  };

  private async ask(): Promise<void> {
    const { told } = this;
    const call = { service: chatContract.name, method: "getChatMembers" } as const;
    const input = { chatId: this.at.id };
    try {
      const members = await callData<readonly ChatMemberDTO[]>(this.connection, { ...call, input });
      if (told === this.told) this.take(members);
    } catch (error) {
      this.error = error;
      this.tell();
    }
  }

  public rest(): void {
    for (const stop of this.stops) stop();
    this.stops = [];
    if (seen.get(this.connection) === this) seen.delete(this.connection);
  }

  public end(): void {
    this.rest();
    this.isOver = true;
    this.people.release();
  }

  private take(members: readonly ChatMemberDTO[]): void {
    this.all = members;
    this.error = undefined;
    this.tell();
  }

  private readonly tell = (): void => {
    if (!this.isOver) this.show(this.company());
  };

  private company(): Company {
    const { all: data, error } = this;
    const { me } = this.at;
    const everywhere = this.connection.getState().serviceAccess?.[chatContract.name];
    const here = data?.find(({ userId }) => userId === me)?.level;
    const mine = Math.max(rank(everywhere), rank(here));
    const admins = data?.filter(({ level }) => level === "Admin").length ?? 0;
    // As the server has it: a moderator takes out whoever may do less, an admin anybody, and the
    // chat keeps an admin
    const canGo = ({ userId, level }: ChatMemberDTO): boolean =>
      userId !== me &&
      mine >= rank("Moderate") &&
      (level !== "Admin" || admins > 1) &&
      (mine === rank("Admin") || rank(level) < mine);
    return {
      ...(data && {
        members: data.map((member) => ({
          ...{ id: member.userId, level: member.level, canGo: canGo(member) },
          name: this.people.nameOf(member.userId, member.user.name ?? "User"),
          face: this.people.faceOf(member.userId, member.user.image),
        })),
      }),
      ...{ canChange: mine >= rank("Moderate"), canDelete: mine === rank("Admin") },
      ...(error !== undefined && { error }),
    };
  }
}

const mutate = <T>(connection: QuickdrawConnection, method: string, input: object): Promise<T> =>
  callData<T>(connection, { service: chatContract.name, method, kind: "mutation", input });

/** Says why nobody came, or nothing when they're in the chat now. */
export async function invite(connection: QuickdrawConnection, chatId: string, userName: string) {
  const input = { chatId, userName, level: "Read" };
  const answer = await mutate<{ error?: "user_not_found" | "already_member" }>(
    connection,
    "inviteByName",
    input,
  );
  return answer.error;
}
/** Everybody hears of it by itself, as of all the others here. */
export async function takeOut(connection: QuickdrawConnection, id: string, userId: string) {
  await mutate(connection, "removeUser", { id, userId });
}
export async function deleteChat(connection: QuickdrawConnection, id: string) {
  await mutate(connection, "deleteChat", { id });
}
