// What a person sees of those who may come to their board, and what each press does.
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw/fill";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import type { May, Person, Shares } from "./shares";
import Drawing from "./shares-drawing";

interface Around {
  readonly shares: Shares;
  /** Puts the board's address where one can paste it. */
  readonly copy: () => Promise<void>;
  readonly close: () => void;
}
interface State {
  /** Null until they have come. */
  readonly people: readonly Person[] | null;
  /** What the field for the next one says. */
  readonly name: string;
  readonly isAdding: boolean;
  /** What went wrong the last time. */
  readonly wrong: string | null;
  readonly isCopied: boolean;
}

const WORDS: Readonly<Record<May, string>> = {
  look: "Only looks",
  draw: "Draws",
  share: "Draws and shares",
};

/** What a row does. */
interface Does {
  readonly change: (id: string, may: May) => void;
  readonly takeOff: (id: string) => void;
}
const Row = ({ id, name, may, is }: Person, does: Does): Fill<typeof Drawing, "Person"> => ({
  is: is === "guest" ? "guest" : "fixed",
  Called: name,
  Is: is === "me" ? "You" : "Owner",
  May: {
    says: WORDS[may],
    onPress: () => {
      does.change(id, may === "draw" ? "look" : "draw");
    },
  },
  Off: {
    says: `Take ${name} off this board`,
    onPress: () => {
      does.takeOff(id);
    },
  },
});

const why = (error: unknown): string =>
  error instanceof Error ? error.message : "That didn't work. Try again.";

export function sharesScreen({ shares, copy, close }: Around): Screen<State> {
  // one object for all rows, so none of them runs again for nothing
  let does: Does | undefined;
  return {
    start: () => ({ people: null, name: "", isAdding: false, wrong: null, isCopied: false }),
    follow: (set) => {
      const tried = (work: Promise<void>): void => {
        work.then(
          () => {
            set(() => ({ wrong: null }));
          },
          (error: unknown) => {
            set(() => ({ wrong: why(error) }));
          },
        );
      };
      does = {
        change: (id, may) => {
          tried(shares.change(id, may));
        },
        takeOff: (id) => {
          tried(shares.takeOff(id));
        },
      };
      return shares.follow((people) => {
        set(() => ({ people }));
      });
    },
    show: ({ people, name, isAdding, wrong, isCopied }, set) => {
      const words = name.trim();
      const canAdd = words !== "" && !isAdding;
      const add = (): void => {
        set(() => ({ isAdding: true, wrong: null }));
        shares.add(words).then(
          () => {
            set(() => ({ isAdding: false, name: "" }));
          },
          (error: unknown) => {
            const isNobody = error instanceof QuickdrawError && error.code === "NOT_FOUND";
            const said = isNobody ? `Nobody here is called “${words}”.` : why(error);
            set(() => ({ isAdding: false, wrong: said }));
          },
        );
      };
      return fill(Drawing, "Share", {
        is: wrong === null ? null : "wrong",
        Close: close,
        Name: {
          value: name,
          onType: (typed) => {
            set(() => ({ name: typed }));
          },
          onEnter: () => {
            if (canAdd) add();
          },
        },
        Add: canAdd ? add : null,
        Wrong: wrong ?? undefined,
        List: people === null ? "connecting" : "there",
        Person: people && does ? each(people, Row, does) : undefined,
        Copy: {
          says: isCopied ? "Copied" : "Copy the address",
          onPress: () => {
            copy().then(
              () => {
                set(() => ({ isCopied: true }));
              },
              () => {
                set(() => ({ wrong: "Copy the address at the top of your browser." }));
              },
            );
          },
        },
      });
    },
  };
}
