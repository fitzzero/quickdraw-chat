// What stands beside a chat, or on a phone slides over it: its name, who's in it, and what one may do
// there.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { type Fill, each } from "@fitzzero/quickdraw-ui/draw/fill";
import type { Setter } from "@fitzzero/quickdraw-ui/engine";
import { whyOf } from "../standard";
import type Drawing from "./chat-drawing";
import { LONGEST } from "./chats";
import { type Company, LiveMembers, type Member, deleteChat, invite, takeOut } from "./members";

/** Something that one has to confirm. */
interface Question {
  readonly asks: string;
  readonly then: string;
  readonly answer: string;
  readonly go: () => Promise<void>;
}
/** Whether to delete the chat. Any other question is about a member, and is called by their id. */
const DELETE = "delete";
/** Where something can go wrong. It says so right there. */
type Place = "renamed" | "invited" | "done";
export interface Beside {
  readonly company: Company;
  /** What the field for a new name says, or nothing while one only reads the name. */
  readonly newTitle: string | undefined;
  readonly userName: string;
  /** The server is looking for them, so nobody can ask twice. */
  readonly isInviting: boolean;
  /** Which question is open. */
  readonly question: string | undefined;
  /** One has said yes, and the server hasn't answered yet. */
  readonly isGoing: boolean;
  /** Why something didn't work, as a sentence. */
  readonly whyNot: Readonly<Partial<Record<Place, string | undefined>>>;
}
type Set = Setter<Beside>;
/** Nothing asks anybody. */
const CLOSED = { question: undefined, isGoing: false } as const;

/** Says at this place what went wrong, or that nothing did. */
const say = (set: Set, place: Place, why?: string): void => {
  set(({ whyNot }) => ({ whyNot: { ...whyNot, [place]: why } }));
};

/** The name of the chat, and the field for a new one. Whoever goes elsewhere keeps what they have typed. */
function titleOf(now: Beside, set: Set, title: string, keep: () => void) {
  const { newTitle, whyNot, company } = now;
  return {
    Title: newTitle === undefined ? "seen" : "renaming",
    "Its title": company.canChange ? "can change" : null,
    "Chat title": title,
    Rename: {
      says: "Rename chat",
      onPress: () => {
        say(set, "renamed");
        set(() => ({ newTitle: title }));
      },
    },
    "New title": {
      value: newTitle ?? "",
      onType: (typed: string) => {
        set(() => ({ newTitle: typed.slice(0, LONGEST) }));
      },
      onEnter: keep,
      onLeave: keep,
      onEscape: () => {
        set(() => ({ newTitle: undefined }));
      },
    },
    "Not renamed": whyNot.renamed,
  } as const;
}

/** Inviting somebody by their name. */
function inviteOf(now: Beside, set: Set, go: (name: string) => void) {
  const { userName, whyNot, isInviting } = now;
  const name = userName.trim();
  const canAsk = name !== "" && !isInviting;
  const ask = (): void => {
    set(() => ({ isInviting: true }));
    go(name);
  };
  return {
    Invite: whyNot.invited === undefined ? null : "not invited",
    Username: {
      value: userName,
      onType: (typed: string) => {
        say(set, "invited");
        set(() => ({ userName: typed }));
      },
      onEnter: () => {
        if (canAsk) ask();
      },
    },
    "Let in": { says: "Invite", onPress: canAsk ? ask : null },
    "Not invited": whyNot.invited,
  } as const;
}

const ROLES = { Public: "Member", Read: "Member", Moderate: "Moderator", Admin: "Admin" } as const;
const MemberRow = (
  member: Member,
  ask: (member: Member) => void,
): Fill<typeof Drawing, "Member"> => {
  const { name, face, level, canGo } = member;
  return {
    is: canGo ? "can go" : null,
    Face: { src: face, letter: name },
    Name: name,
    Role: ROLES[level],
    Remove: {
      says: `Remove ${name}`,
      onPress: () => {
        ask(member);
      },
    },
  };
};
const Gray = (_: number): Fill<typeof Drawing, "Gray member"> => ({});

/** What one has to confirm, while it's open. */
function questionOf({ question, isGoing }: Beside, set: Set, its: Question | undefined) {
  if (its === undefined) return null;
  const close = (): void => {
    set(() => CLOSED);
  };
  // By the time of an answer, it can be another one, or none, or the same once more, which nobody has answered yet
  const done = (): void => {
    set((now) => (now.question === question && now.isGoing ? CLOSED : {}));
  };
  const go = (): void => {
    set(() => ({ isGoing: true }));
    its.go().then(done, (error: unknown) => {
      done();
      say(set, "done", whyOf(error));
    });
  };
  return {
    "Are you sure": its.asks,
    "What happens then": its.then,
    Cancel: isGoing ? null : close,
    "Do it": { says: its.answer, onPress: isGoing ? null : go },
    onClose: isGoing ? null : close,
  };
}

/** What somebody has to do with the chat itself. */
interface At {
  readonly id: string;
  readonly connection: QuickdrawConnection;
  /** The chat is gone, so this leads to all the others. */
  readonly leave: () => void;
}
/** Gives the chat another name, and fails when the server refuses. */
type Rename = (title: string) => Promise<void>;
const NOTHING: Beside = {
  ...{ company: { canChange: false, canDelete: false }, newTitle: undefined, userName: "" },
  ...{ isInviting: false, ...CLOSED, whyNot: {} },
};

/** Says why they aren't in the chat now. */
async function askIn({ id, connection }: At, name: string): Promise<string | undefined> {
  try {
    const why = await invite(connection, id, name);
    if (why === undefined) return undefined;
    return why === "user_not_found" ? "User not found" : `${name} is in this chat already`;
  } catch (error) {
    return whyOf(error);
  }
}

/**
 * What stands beside the chat of this id. It outlives the page: an answer that comes late is there
 * for whoever comes back.
 */
export class BesideChat {
  public now = NOTHING;
  private title = "";
  private live: LiveMembers | undefined;
  /** Whoever looks at it, if somebody does. */
  private tell: ((now: Beside) => void) | undefined;

  constructor(
    private readonly at: At,
    private readonly rename: Rename,
  ) {}

  /**
   * Begins as soon as it's known who is here. `show` hears whenever something changes, until `rest`. Whoever
   * comes back sees at once who was there, and the server is asked again.
   */
  public start(me: string, show: (now: Beside) => void): void {
    const { id, connection } = this.at;
    this.tell = show;
    this.live ??= new LiveMembers(connection, { id, me }, (company) => {
      const { members, error } = company;
      const isNews = members !== undefined || error !== undefined;
      // Who was there stays until the server has answered
      if (!isNews && this.now.company.members !== undefined) return;
      // Whoever may not answer a question any more isn't asked. Until the members are there, nobody knows that
      const isOver = members !== undefined && this.questionFor(company) === undefined;
      this.set(() => ({ company, ...(isOver && CLOSED) }));
    });
    this.live.start();
  }

  public rest(): void {
    this.live?.rest();
    this.tell = undefined;
  }

  /** Whoever comes back only reads the name, and nothing asks them. */
  public close(): void {
    this.keep();
    this.set(() => CLOSED);
  }

  public end(): void {
    this.rest();
    this.live?.end();
    this.live = undefined;
  }

  public show(now: Beside, title = "") {
    const { set, keep } = this;
    const { whyNot } = now;
    this.title = title;
    const { members, error, canChange, canDelete } = now.company;
    const Details = {
      is: [
        ...(canChange ? (["can change"] as const) : []),
        ...(canDelete ? (["can delete"] as const) : []),
        ...(whyNot.renamed === undefined ? [] : (["not renamed"] as const)),
        ...(whyNot.done === undefined ? [] : (["not done"] as const)),
      ],
      ...titleOf(now, set, title, keep),
      ...inviteOf(now, set, this.invite),
      Members: error === undefined ? (members ? null : "loading") : "failed",
      "Who's here": "Members",
      Member: each(members, MemberRow, this.askToGo),
      "Gray member": each([1, 2, 3], Gray),
      "Why no members": error === undefined ? undefined : `Members not loaded: ${whyOf(error)}`,
      Retry: () => {
        this.live?.again();
      },
      "Not done": whyNot.done,
      "Delete Chat": this.askToDelete,
    } as const;
    return { Details, Question: questionOf(now, set, this.questionFor(now.company, now.question)) };
  }

  private readonly set: Set = (change) => {
    this.now = { ...this.now, ...change(this.now) };
    this.tell?.(this.now);
  };

  /** Gives the chat the name that somebody has typed, if they have. */
  private readonly keep = (): void => {
    const { newTitle } = this.now;
    if (newTitle === undefined) return;
    this.set(() => ({ newTitle: undefined }));
    const words = newTitle.trim();
    if (words === "" || words === this.title) return;
    this.rename(words).catch((error: unknown) => {
      say(this.set, "renamed", `Not renamed: ${whyOf(error)}`);
    });
  };

  private readonly invite = (name: string): void => {
    void askIn(this.at, name).then((why) => {
      say(this.set, "invited", why);
      this.set(({ userName }) => ({
        isInviting: false,
        // Whoever is in the chat now doesn't stand in the field any more
        userName: why === undefined && userName.trim() === name ? "" : userName,
      }));
    });
  };

  private ask(question: string): void {
    say(this.set, "done");
    this.set(() => ({ question }));
  }
  private readonly askToGo = ({ id }: Member): void => {
    this.ask(id);
  };
  private readonly askToDelete = (): void => {
    this.ask(DELETE);
  };

  /** What the open question says, as long as one may do that. */
  private questionFor(company: Company, question = this.now.question): Question | undefined {
    const { id, connection, leave } = this.at;
    if (question === DELETE) {
      if (!company.canDelete) return undefined;
      return {
        ...{ asks: "Delete this chat?", answer: "Delete" },
        then: "This action cannot be undone. All messages will be permanently deleted.",
        go: async () => {
          await deleteChat(connection, id);
          // Whoever has gone on by then stays where they are
          if (this.tell) leave();
        },
      };
    }
    const member = company.members?.find((one) => one.id === question && one.canGo);
    if (member === undefined) return undefined;
    return {
      ...{ asks: "Remove this member?", answer: "Confirm" },
      then: `Are you sure you want to remove ${member.name} from this chat?`,
      go: () => takeOut(connection, id, member.id),
    };
  }
}
