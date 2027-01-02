// What a person sees of the keys for their agents, and what each press does.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw/fill";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import type { KeyRow, Keys, Seen } from "./keys";
import Drawing from "./keys-drawing";

interface Around {
  readonly keys: Keys;
  readonly copy: (text: string) => Promise<void>;
  readonly close: () => void;
}
interface State {
  readonly seen: Seen;
  /** What the field for the next key says. */
  readonly name: string;
  readonly isMaking: boolean;
  /** What went wrong the last time, in the server's words. */
  readonly wrong: string | null;
  /** The two lines of a new key, as long as its person looks at them. */
  readonly lines: string | null;
  readonly isCopied: boolean;
}

/** The server takes no longer name. */
const LONGEST = 60;

/** What a row does. */
type TakeBack = (id: string) => void;
const Row = ({ id, name, about }: KeyRow, takeBack: TakeBack): Fill<typeof Drawing, "Key"> => ({
  Called: name,
  About: about,
  "Take back": () => {
    takeBack(id);
  },
});

function statesOf(seen: Seen) {
  if (seen.is === "off") return null;
  if (seen.is !== "there") return seen.is;
  return seen.rows.length === 0 ? "empty" : "there";
}
const why = (error: unknown): string =>
  error instanceof Error ? error.message : "That didn't work. Try again.";

/** The lines of a new key, once. */
function newKey(
  { lines, isCopied }: State,
  set: Setter<State>,
  copy: Around["copy"],
): Fill<typeof Drawing, "New key"> | null {
  if (lines === null) return null;
  const done = (): void => {
    set(() => ({ lines: null, isCopied: false }));
  };
  return {
    Lines: lines,
    Copy: {
      says: isCopied ? "Copied" : "Copy",
      onPress: () => {
        copy(lines).then(
          () => {
            set(() => ({ isCopied: true }));
          },
          // the words can still be marked by hand
          () => undefined,
        );
      },
    },
    Done: done,
    onClose: done,
  };
}

export function keysScreen({ keys, copy, close }: Around): Screen<State> {
  // one function for all rows, so none of them runs again for nothing
  let takeBack: TakeBack | undefined;
  return {
    start: () => ({
      seen: { is: "connecting" },
      name: "",
      isMaking: false,
      wrong: null,
      lines: null,
      isCopied: false,
    }),
    follow: (set) => {
      takeBack = (id) => {
        keys.takeBack(id).catch((error: unknown) => {
          set(() => ({ wrong: why(error) }));
        });
      };
      return keys.follow((seen) => {
        set(() => ({ seen }));
      });
    },
    show: (now, set) => {
      const { seen, name, isMaking, wrong } = now;
      const words = name.trim();
      const canMake = words !== "" && !isMaking;
      const make = (): void => {
        set(() => ({ isMaking: true, wrong: null }));
        keys.make(words).then(
          (lines) => {
            set(() => ({ isMaking: false, name: "", lines }));
          },
          (error: unknown) => {
            set(() => ({ isMaking: false, wrong: why(error) }));
          },
        );
      };
      return fill(Drawing, "Agents", {
        is: wrong === null ? null : "wrong",
        Close: close,
        Name: {
          value: name,
          onType: (typed) => {
            set(() => ({ name: typed.slice(0, LONGEST) }));
          },
          onEnter: () => {
            if (canMake) make();
          },
        },
        Make: canMake ? make : null,
        Wrong: wrong ?? undefined,
        List: statesOf(seen),
        Key: seen.is === "there" && takeBack ? each(seen.rows, Row, takeBack) : undefined,
        "New key": newKey(now, set, copy),
      });
    },
  };
}
