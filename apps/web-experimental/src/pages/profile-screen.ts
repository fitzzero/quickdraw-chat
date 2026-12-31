// The page about oneself: who I am, and my name to change.
import { fill } from "@fitzzero/quickdraw-ui/draw";
import { reload } from "../app";
import { type Around, type Open, onDesk, onPhone, sorry } from "./frame-screen";
import { signedOut } from "./nowhere-screen";
import { type OurPage, type Setter, connection, frame } from "./pages";
import { type Renaming, renamingOf } from "./profile";
import Drawing from "./profile-drawing";
import { look } from "./profile-look";
import { isPhone } from "./windows";

interface State extends Open {
  /** One reads my name, or has the field for another one. */
  readonly is: "seen" | "editing";
  /** The other one, as long as the server doesn't have it. */
  readonly edits: Renaming;
}

/** The field for another name, and its buttons. */
function editing({ edits }: State, me: { readonly id: string } | undefined, set: Setter<State>) {
  const its = edits.of(me);
  const name = its.text("name");
  const close = (): void => {
    its.back?.();
    set(() => ({ is: "seen" }));
  };
  const isGoing = its.is === "saving" || its.is === "waiting";
  // Whoever has changed nothing is done. And while a name is on its way, nobody can ask twice
  const save = its.save ?? (isGoing ? null : close);
  return {
    "New name": {
      ...name,
      // What the server has against all of it stands here as well: there's only this one field
      wrong: name.wrong ?? its.wrong,
      onEnter: save ?? undefined,
      onEscape: close,
    },
    Save: save,
    Cancel: close,
  } as const;
}
/** Who I am, on a desk as on a phone. */
function mine(now: Around & State, set: Setter<State>) {
  const { who, is } = now;
  const me = typeof who === "string" ? undefined : who;
  const isThere = now.isSlow ? (["there", "slow"] as const) : "there";
  return {
    Mine: who === "too old" || me?.error !== undefined ? "failed" : isThere,
    Beside: me === undefined ? "loading" : is,
    Face: { src: me?.face, letter: me?.name ?? "" },
    "My name": me?.name,
    "My email": me?.email,
    Edit: {
      says: "Edit display name",
      onPress: () => {
        set(() => ({ is: "editing" }));
      },
    },
    ...editing(now, me, set),
    ...sorry(now, me?.error, reload),
  } as const;
}

/** Closes the field for another name, as long as somebody is on the page. */
const field = { close: (): void => undefined };
const renaming = renamingOf(connection, () => {
  field.close();
});
const profile: OurPage<"/profile", State> = {
  tab: "Profile",
  skin: ({ puts }) => puts(look),
  start: () => ({ is: "seen", edits: renaming.current() }),
  follow: (set) => {
    const hear = (): void => {
      set(() => ({ edits: renaming.current() }));
    };
    hear();
    field.close = () => {
      set(() => ({ is: "seen" }));
    };
    return renaming.subscribe(hear);
  },
  show: (now, set) => {
    if (now.who === "nobody") return signedOut(now);
    const own = mine(now, set);
    return isPhone(now)
      ? fill(Drawing, "My profile phone", { ...onPhone(now, frame, set), Main: own })
      : fill(Drawing, "My profile", { ...onDesk(now, frame, set), ...own });
  },
};
export default profile;
export { look };
