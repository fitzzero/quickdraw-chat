// What a page looks like that isn't there.
import { lookOf } from "../looks/look";
import Drawing from "./nowhere-drawing";

/** Where one goes from there. It's a link, and the only thing to press on this page. */
const way = { pad: [8, 20], words: { weight: 600 } } as const;
const first = {
  line: 1,
  fill: { from: 0x7f52ffff, to: 0x5b2fe0ff },
  edge: { from: 0xd6c6ffff, to: 0x8a62ffff },
  ink: 0xffffffff,
  light: 0x7c4dffff,
  glow: { soft: 22, strong: 0.6 },
  hover: { edge: { from: 0xffffffff, to: 0xb79dffff }, glow: { far: 1, soft: 34, strong: 0.95 } },
  press: { fill: { from: 0x5326d6ff, to: 0x6d40f5ff }, glow: { soft: 14, strong: 0.7 } },
} as const;

export const look = lookOf(Drawing, "Not Found", {
  sizes: {
    "Not Found.Page.Main.Nothing": { gap: 12 },
    "Not Found.Page.Main.Nothing.Magnifier": { words: { size: 44, line: 60 } },
    "Not Found.Page.Main.Nothing.Go Home": way,
    "Not Found.Page.Main.Nothing.There": way,
  },
  bones: ({ loud }) => ({
    "Not Found.Page.Main.Nothing.Go Home": loud,
    "Not Found.Page.Main.Nothing.There": loud,
  }),
  glass: {
    "Not Found.Page.Main.Nothing.Go Home": first,
    "Not Found.Page.Main.Nothing.There": first,
  },
});
