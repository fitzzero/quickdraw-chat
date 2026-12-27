// All that this app draws, by the names that people look for. Whoever draws something new puts it here,
// or a test says that it's missing.
import type { Drawing } from "@fitzzero/quickdraw-ui/draw";
import type { Skin } from "@fitzzero/quickdraw-ui/skin";
import { type PageLook, type Puts, lookOf } from "../looks/look";
import { look as chat } from "../pages/chat-look";
import { look as chats } from "../pages/chats-look";
import Frame from "../pages/frame-drawing";
import { look as home } from "../pages/home-look";
import { look as nowhere } from "../pages/nowhere-look";
// ── quickdraw-game:start ──
import { look as scores } from "../pages/scores-look";
// ── quickdraw-game:end ──
import { look as signIn } from "../pages/signin-look";
import { BOARDS } from "./boards";

interface Drawn {
  readonly drawing: Drawing;
  /** What it looks like in this look of the app. */
  readonly wears: (puts: Puts) => Skin;
}
/** What a page adds to a look, it says itself. */
const page = (look: PageLook): Drawn => ({
  drawing: look.drawing,
  wears: (puts) => puts(look),
});
/** What stands around the pages adds nothing: both looks know it. */
const frame = lookOf(Frame, "Frame", { sizes: {}, bones: () => ({}), glass: () => ({}) });

/** A box that several of them have, such as the sidebar, is in the first one's place. */
export const LIBRARY: Readonly<Record<string, Drawn>> = {
  frame: page(frame),
  home: page(home),
  chats: page(chats),
  "one chat": page(chat),
  "sign in": page(signIn),
  // ── quickdraw-game:start ──
  "high scores": page(scores),
  // ── quickdraw-game:end ──
  "not here": page(nowhere),
  ...BOARDS,
};
