// What the list of somebody's boards shows, and what each press does.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import type { Boards, Row, Seen } from "./boards";
import Drawing from "./boards-drawing";

export interface Around {
  readonly boards: Boards;
  /** Where this app is, for the links. */
  readonly here: string;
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
}

const BoardRow = ({ id, title, about }: Row, here: string): Fill<typeof Drawing, "Board"> => ({
  to: `${here}/board/${id}`,
  says: `${title}, ${about}`,
  Name: title,
  About: about,
});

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

/** What the list is right now. Several of these can be true at once. */
function statesOf(seen: Seen) {
  if (seen.is !== "there") return seen.is;
  if (seen.rows.length === 0) return "empty";
  return seen.hasMore ? (["there", "more"] as const) : "there";
}

export const boardsScreen = (around: Around): Screen<State> => ({
  start: () => ({ seen: { is: "connecting" }, title: null, making: "not yet" }),
  follow: (set) =>
    around.boards.follow((seen) => {
      set(() => ({ seen }));
    }),
  show: (now, set) => {
    const { seen } = now;
    const isThere = seen.is === "there";
    return fill(Drawing, "Boards", {
      Home: around.here,
      New: isThere
        ? () => {
            set(() => ({ title: "", making: "not yet" }));
          }
        : null,
      List: statesOf(seen),
      Board: isThere ? each(seen.rows, BoardRow, around.here) : undefined,
      Older: () => {
        around.boards.more();
      },
      "Sign in": around.signIn,
      Again: around.reload,
      Standard: "/",
      "New board": askFor(now, set, around),
    });
  },
});
