// What a page looks like that isn't there.
import { type PageLook, common } from "./look";

const { plain } = common;

/** Where one goes from there. It's a link, and the only thing to press on this page. */
const way = { pad: [10, 18], round: 10, words: { weight: 600 } } as const;

export const look: PageLook = {
  sizes: {
    "Not Found.Page": plain,
    "Not Found.Page.Main": plain,
    "Not Found.Page.Main.Nothing": { ...plain, pad: 24, gap: 12 },
    "Not Found.Page.Main.Nothing.Magnifier": { words: { size: 44, line: 60 } },
    "Not Found.Page.Main.Nothing.Not Found": { words: { size: 22, line: 30 } },
    "Not Found.Page.Main.Nothing.Go Home": way,
    "Not Found.Page.Main.Nothing.There": way,
  },
  colors: () => ({}),
};
