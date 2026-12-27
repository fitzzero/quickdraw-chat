// An address that no page has, one that only the standard app has so far, and one that's only for
// whoever is signed in.
import { fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { HERE, SIGN_IN_AT, here } from "../app";
import type { Code, Stand } from "./addresses";
import type { Around } from "./frame";
import { onDesk, onPhone } from "./frame-screen";
import Drawing from "./nowhere-drawing";
import { look } from "./nowhere-look";

interface State {
  readonly around: Around;
}
type Why = "nowhere" | "not yet" | "signed out";
const nothing = (frame: Stand["frame"], is: Why): Screen<State> => ({
  start: () => ({ around: frame.now }),
  follow: (set) =>
    frame.follow((around) => {
      set(() => ({ around }));
    }),
  show: ({ around }) => {
    const ways = { "Go Home": HERE, There: around.path, "To the sign-in": here(SIGN_IN_AT) };
    const own = { Nothing: is, ...ways };
    return around.isPhone
      ? fill(Drawing, "Not here phone", { ...onPhone(around, frame), Main: own })
      : fill(Drawing, "Not here", { ...onDesk(around, frame), ...own });
  },
});

const codeOf = (is: Why): Code => ({
  look,
  open: ({ frame }) => {
    const screen = nothing(frame, is);
    return (show) => {
      show(screen);
    };
  },
});
export const nowhere = codeOf("nowhere");
export const notYet = codeOf("not yet");
export const signedOut = codeOf("signed out");
