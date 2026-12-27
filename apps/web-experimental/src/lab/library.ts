// All that this app draws, by the names that people look for. Whoever draws something new puts it here,
// or a test says that it's missing. The frame comes along with each page that stands in it.
import type { Drawing } from "@fitzzero/quickdraw-ui/draw";
import type { Skin } from "@fitzzero/quickdraw-ui/skin";
import type { PageLook, Puts } from "../looks/look";
import { look as chat } from "../pages/chat-look";
import { look as chats } from "../pages/chats-look";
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
/** A page in the frame says itself what it adds to a look. */
const page = (look: PageLook): Drawn => ({
  drawing: look.drawing,
  wears: (puts) => puts(look),
});
export const LIBRARY: Readonly<Record<string, Drawn>> = {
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
