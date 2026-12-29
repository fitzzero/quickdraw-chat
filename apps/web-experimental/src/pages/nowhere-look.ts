// The boxes of a page that isn't there: how large they are, and what for.
import { inTheMiddle, lookOf } from "../looks/look";
import Drawing from "./nowhere-drawing";

/** Where one goes from there. It's a link, and the only thing to press on this page. */
const way = { pad: [8, 20], middle: true, words: { weight: 600 }, job: "first" } as const;
const sign = { words: { size: 44, line: 60 } } as const;
export const look = lookOf(Drawing, "Not here", {
  "Not here.Page.Main.Nothing": { gap: 12 },
  "Not here.Page.Main.Nothing.Magnifier": sign,
  "Not here.Page.Main.Nothing.Not Found": inTheMiddle,
  "Not here.Page.Main.Nothing.Go Home": way,
  "Not here.Page.Main.Nothing.Lock": sign,
  "Not here.Page.Main.Nothing.Sign In Required": inTheMiddle,
  "Not here.Page.Main.Nothing.To the sign-in": way,
});
