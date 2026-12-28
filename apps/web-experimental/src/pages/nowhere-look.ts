// What a page looks like that isn't there.
import { lookOf } from "../looks/look";
import Drawing from "./nowhere-drawing";

/** Where one goes from there. It's a link, and the only thing to press on this page. */
const way = { pad: [8, 20], middle: true, words: { weight: 600 } } as const;
export const look = lookOf(Drawing, "Not here", {
  sizes: {
    "Not here.Page.Main.Nothing": { gap: 12 },
    "Not here.Page.Main.Nothing.Magnifier": { words: { size: 44, line: 60 } },
    "Not here.Page.Main.Nothing.Go Home": way,
    "Not here.Page.Main.Nothing.There": way,
    "Not here.Page.Main.Nothing.Lock": { words: { size: 44, line: 60 } },
    "Not here.Page.Main.Nothing.To the sign-in": way,
  },
  bones: ({ loud }) => ({
    "Not here.Page.Main.Nothing.Go Home": loud,
    "Not here.Page.Main.Nothing.There": loud,
    "Not here.Page.Main.Nothing.To the sign-in": loud,
  }),
  glass: ({ first }) => ({
    "Not here.Page.Main.Nothing.Go Home": first,
    "Not here.Page.Main.Nothing.There": first,
    "Not here.Page.Main.Nothing.To the sign-in": first,
  }),
});
