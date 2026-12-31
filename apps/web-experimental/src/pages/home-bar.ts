// The bar over the home page. That one stands free, so on a desk its bar has what is in the menu of all other
// pages. On a phone, the same menu opens there as everywhere.
import { APP, CODE, LOGO } from "../standard";
import type { Frame } from "./frame";
import {
  type Around,
  type Open,
  drawer,
  hasChats,
  leads,
  opener,
  over,
  standard,
  user,
} from "./frame-screen";
import type { Setter } from "./pages";

const toHome = (around: Around) => ({ ...leads("/", around), says: APP });
const SIGN = { Logo: LOGO, App: APP } as const;

export const barOnDesk = (around: Around, frame: Frame, set: Setter<Open>) => ({
  Bar: {
    Brand: toHome(around),
    ...SIGN,
    Menu: hasChats(around) ? ("with chats" as const) : null,
    Start: leads("/", around),
    Chats: leads("/chats", around),
    // ── quickdraw-game:start ──
    Play: leads("/game", around),
    Scores: leads("/scores", around),
    // ── quickdraw-game:end ──
    // That's no page in the frame, so it comes as a document of its own
    Boards: "/board",
    ...user(around, frame, set),
    Standard: standard,
    Code: CODE,
  },
  ...over(around, frame, set),
});
export const barOnPhone = (around: Around, frame: Frame, set: Setter<Open>) => ({
  Bar: {
    ...opener(frame, set),
    Brand: { ...toHome(around), ...SIGN },
    Standard: standard,
  },
  ...drawer(around, frame, set),
  ...over(around, frame, set),
});
