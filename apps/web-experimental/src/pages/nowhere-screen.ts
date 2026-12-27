// An address that no page has, and one that only the standard app has so far.
import { fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { HERE } from "../app";
import type { Shows, Stand } from "./addresses";
import type { Around } from "./frame";
import { onDesk, onPhone } from "./frame-screen";
import Drawing from "./nowhere-drawing";

interface State {
  readonly around: Around;
}
const nothing = (frame: Stand["frame"], is: "nowhere" | "not yet"): Screen<State> => ({
  start: () => ({ around: frame.now }),
  follow: (set) =>
    frame.follow((around) => {
      set(() => ({ around }));
    }),
  show: ({ around }) => {
    const own = { Nothing: is, "Go Home": HERE, There: around.path };
    return around.isPhone
      ? fill(Drawing, "Not Found phone", { ...onPhone(around, frame), Main: own })
      : fill(Drawing, "Not Found", { ...onDesk(around, frame), ...own });
  },
});

const shows =
  (is: "nowhere" | "not yet") =>
  ({ frame }: Stand): Shows => {
    const screen = nothing(frame, is);
    return (show) => {
      show(screen);
    };
  };
export const openNowhere = shows("nowhere");
export const openNotYet = shows("not yet");
