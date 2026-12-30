// The page about oneself: who I am, and my name to change.
import { fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import { reload } from "../app";
import { whyOf } from "../standard";
import type { Code, Stand } from "./addresses";
import type { Around } from "./frame";
import { onDesk, onPhone, sorry } from "./frame-screen";
import { LONGEST, rename } from "./me";
import Drawing from "./profile-drawing";
import { look } from "./profile-look";

interface State {
  readonly around: Around;
  /** What the field for another name says, or nothing while one only reads it. */
  readonly newName: string | undefined;
  /** The server hasn't answered yet, so nobody can ask twice. */
  readonly isSaving: boolean;
  readonly whyNot: string | undefined;
}
const READING = { newName: undefined, isSaving: false, whyNot: undefined } as const;

/** The field for another name, and its buttons. */
function editing({ newName, isSaving, whyNot }: State, set: Setter<State>, save: () => void) {
  return {
    Editing: whyNot === undefined ? null : "not saved",
    "New name": {
      value: newName ?? "",
      onType: (typed: string) => {
        set(() => ({ newName: typed.slice(0, LONGEST), whyNot: undefined }));
      },
      onEnter: save,
      onEscape: () => {
        set(() => READING);
      },
    },
    "Why not": whyNot,
    Save: isSaving ? null : save,
    Cancel: () => {
      set(() => READING);
    },
  } as const;
}
/** Who I am, on a desk as on a phone. */
function mine(now: State, set: Setter<State>, save: () => void) {
  const { around, newName } = now;
  const { who } = around;
  const me = typeof who === "string" ? undefined : who;
  const isKnown = newName === undefined ? "seen" : "editing";
  const isThere = around.isSlow ? (["there", "slow"] as const) : "there";
  return {
    Mine: who === "too old" || me?.error !== undefined ? "failed" : isThere,
    Beside: me === undefined ? "loading" : isKnown,
    Face: { src: me?.face, letter: me?.name ?? "" },
    "My name": me?.name,
    "My email": me?.email,
    Edit: {
      says: "Edit display name",
      onPress: () => {
        set(() => ({ ...READING, newName: me?.name }));
      },
    },
    ...editing(now, set, save),
    ...sorry(around, me?.error, reload),
  } as const;
}

function profileScreen({ connection, frame }: Stand): Screen<State> {
  /** Asks the server for another name, unless it's the same. */
  function save(now: State, set: Setter<State>): void {
    const { newName = "" } = now;
    const { who } = now.around;
    const name = newName.trim();
    if (typeof who === "string" || now.isSaving) return;
    if (name === "" || name === who.name) {
      set(() => READING);
      return;
    }
    set(() => ({ isSaving: true }));
    // By the time of the answer, somebody can have typed another one, or none at all
    const settle = (change: Partial<State>): void => {
      set((then) =>
        then.newName === newName ? { isSaving: false, ...change } : { isSaving: false },
      );
    };
    rename(connection, who.id, name).then(
      (taken) => {
        settle(taken ? { whyNot: "That name is already taken" } : READING);
      },
      (error: unknown) => {
        settle({ whyNot: whyOf(error) });
      },
    );
  }
  return {
    start: () => ({ around: frame.now, ...READING }),
    follow: (set) =>
      frame.follow((around) => {
        set(() => ({ around }));
      }),
    show: (now, set) => {
      const { around } = now;
      const own = mine(now, set, () => {
        save(now, set);
      });
      return around.isPhone
        ? fill(Drawing, "My profile phone", { ...onPhone(around, frame), Main: own })
        : fill(Drawing, "My profile", { ...onDesk(around, frame), ...own });
    },
  };
}

export const profile: Code = {
  look,
  open: (stand) => {
    const screen = profileScreen(stand);
    return (show) => {
      show(screen);
    };
  },
};
