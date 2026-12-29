// What the list of somebody's boards shows, and what each press does.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import { HOME, toStandard } from "../app";
import type { Boards, Row, Seen } from "./boards";
import Drawing from "./boards-drawing";
import { lossOf } from "./words";

export interface Around {
  readonly boards: Boards;
  /** Goes to a board. */
  readonly open: (id: string) => void;
  readonly signIn: () => void;
  readonly reload: () => void;
}
interface State {
  readonly seen: Seen;
  /** What the dialog's field says, or null while there is no dialog. */
  readonly title: string | null;
  /** The new board is on its way, or that went wrong. */
  readonly making: "not yet" | "now" | "wrong";
  /** The id of the board that the other dialog is about: one deletes it, or leaves it. */
  readonly going: string | null;
  readonly isGoing: "not yet" | "now" | "wrong";
}

/** What all rows share. */
interface Rows {
  readonly ask: (id: string) => void;
}
const BoardRow = (row: Row, { ask }: Rows): Fill<typeof Drawing, "Board"> => {
  const { id, title, about, owner } = row;
  return {
    Open: { to: `/board/${id}`, says: `${title}, ${about}` },
    Name: title,
    About: about,
    More: {
      says: `${owner === undefined ? "Delete" : "Leave"} ${title}`,
      onPress: () => {
        ask(id);
      },
    },
  };
};

/** The server takes no longer title. */
const LONGEST = 200;

/** The dialog for a new board, while it's open. */
function askFor(
  { title, making }: State,
  set: Setter<State>,
  { boards, open }: Around,
): Fill<typeof Drawing, "New board"> | null {
  if (title === null) return null;
  const words = title.trim();
  const make = (): void => {
    set(() => ({ making: "now" }));
    boards.create(words).then(open, () => {
      set(() => ({ making: "wrong" }));
    });
  };
  const canMake = words !== "" && making !== "now";
  return {
    is: making === "wrong" ? "wrong" : null,
    Title: {
      value: title,
      onType: (typed) => {
        set(() => ({ title: typed.slice(0, LONGEST) }));
      },
      onEnter: () => {
        if (canMake) make();
      },
    },
    Create: canMake ? make : null,
    onClose: () => {
      set(() => ({ title: null, making: "not yet" }));
    },
  };
}

/** The dialog in which one deletes a board, or leaves it. */
function goodbye(
  { seen, going, isGoing }: State,
  set: Setter<State>,
  { boards }: Around,
): Fill<typeof Drawing, "Goodbye"> | null {
  const row = seen.is === "there" ? seen.rows.find((one) => one.id === going) : undefined;
  if (row === undefined) return null;
  const { id, title, owner, others } = row;
  const isMine = owner === undefined;
  const close = (): void => {
    set(() => ({ going: null, isGoing: "not yet" }));
  };
  const go = (): void => {
    set(() => ({ isGoing: "now" }));
    (isMine ? boards.delete(id) : boards.goFrom(id)).then(close, () => {
      set(() => ({ isGoing: "wrong" }));
    });
  };
  const press = isGoing === "now" ? null : go;
  const states = [
    ...(isMine ? (["mine"] as const) : (["somebody else's"] as const)),
    ...(isMine && others.length > 0 ? (["with others"] as const) : []),
    ...(isGoing === "wrong" ? (["wrong"] as const) : []),
  ];
  return {
    is: states,
    Question: `${isMine ? "Delete" : "Leave"} “${title}”?`,
    Others: lossOf(others),
    Owner: `${owner ?? ""} can let you in again.`,
    ...{ Delete: press, Leave: press, Keep: close, Stay: close },
    onClose: close,
  };
}

/** What the list is right now. Several of these can be true at once. */
function statesOf(seen: Seen) {
  if (seen.is !== "there") return seen.is;
  if (seen.rows.length === 0) return "empty";
  return seen.hasMore ? (["there", "more"] as const) : "there";
}

export function boardsScreen(around: Around): Screen<State> {
  // one object for all rows, so none of them runs again for nothing
  let rows: Rows | undefined;
  return {
    start: () => ({
      seen: { is: "connecting" },
      title: null,
      making: "not yet",
      going: null,
      isGoing: "not yet",
    }),
    follow: (set) => {
      rows = {
        ask: (id) => {
          set(() => ({ going: id, isGoing: "not yet" }));
        },
      };
      return around.boards.follow((seen) => {
        set(() => ({ seen }));
      });
    },
    show: (now, set) => {
      const { seen } = now;
      const isThere = seen.is === "there";
      return fill(Drawing, "Boards", {
        Home: HOME,
        New: isThere
          ? () => {
              set(() => ({ title: "", making: "not yet" }));
            }
          : null,
        List: statesOf(seen),
        Board: isThere && rows ? each(seen.rows, BoardRow, rows) : undefined,
        Older: () => {
          around.boards.more();
        },
        "Sign in": around.signIn,
        Again: around.reload,
        // Only this app has boards
        Standard: () => {
          toStandard(HOME);
        },
        "New board": askFor(now, set, around),
        Goodbye: goodbye(now, set, around),
      });
    },
  };
}
