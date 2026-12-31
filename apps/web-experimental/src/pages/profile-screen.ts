// The page about oneself: who I am, and my name to change.
import { fill } from "@fitzzero/quickdraw-ui/draw";
import { reload } from "../app";
import { whyOf } from "../standard";
import { type Around, type Open, onDesk, onPhone, sorry } from "./frame-screen";
import { LONGEST, rename } from "./me";
import { signedOut } from "./nowhere-screen";
import { type OurPage, type Setter, connection, frame } from "./pages";
import Drawing from "./profile-drawing";
import { look } from "./profile-look";
import { isPhone } from "./windows";

interface State extends Open {
  /** What the field for another name says, or nothing while one only reads it. */
  readonly newName: string | undefined;
  /** The server hasn't answered yet, so nobody can ask twice. */
  readonly isSaving: boolean;
  readonly whyNot: string | undefined;
}
const READING = { newName: undefined, isSaving: false, whyNot: undefined } as const;

/** The field for another name, and its buttons. */
function editing({ newName, isSaving, whyNot }: State, set: Setter<State>, saves: () => void) {
  return {
    Editing: whyNot === undefined ? null : "not saved",
    "New name": {
      value: newName ?? "",
      onType: (typed: string) => {
        set(() => ({ newName: typed.slice(0, LONGEST), whyNot: undefined }));
      },
      onEnter: saves,
      onEscape: () => {
        set(() => READING);
      },
    },
    "Why not": whyNot,
    Save: isSaving ? null : saves,
    Cancel: () => {
      set(() => READING);
    },
  } as const;
}
/** Who I am, on a desk as on a phone. */
function mine(now: Around & State, set: Setter<State>, saves: () => void) {
  const { who, newName } = now;
  const me = typeof who === "string" ? undefined : who;
  const isKnown = newName === undefined ? "seen" : "editing";
  const isThere = now.isSlow ? (["there", "slow"] as const) : "there";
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
    ...editing(now, set, saves),
    ...sorry(now, me?.error, reload),
  } as const;
}

/** Asks the server for another name, unless it's the same. */
function save(now: Around & State, set: Setter<State>): void {
  const { who, newName = "" } = now;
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

const profile: OurPage<"/profile", State> = {
  tab: "Profile",
  skin: ({ puts }) => puts(look),
  start: () => READING,
  show: (now, set) => {
    if (now.who === "nobody") return signedOut(now);
    const own = mine(now, set, () => {
      save(now, set);
    });
    return isPhone(now)
      ? fill(Drawing, "My profile phone", { ...onPhone(now, frame, set), Main: own })
      : fill(Drawing, "My profile", { ...onDesk(now, frame, set), ...own });
  },
};
export default profile;
export { look };
