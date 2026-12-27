// The page of one board, at /experimental/board/<id>. quickdraw-ui draws the
// board in the whole window. The way back, the title and a few words lie on top
// of it, as ordinary HTML in board.html.
import { bones } from "@fitzzero/quickdraw-ui/skin";
import { type Board, openBoard } from "@fitzzero/quickdraw-ui/web/board";
import { HERE, connect, find, reload, signIn } from "../app";
import { offerAgents } from "./agents";
import { type Seen, openOne } from "./board";
import { titleOf } from "./title";

/** What stands there instead of a board, and what one can do then. */
const WORDS: Readonly<
  Record<Exclude<Seen["is"], "there">, readonly [says: string, button?: string, press?: () => void]>
> = {
  connecting: ["Connecting…"],
  "signed out": ["You are signed out.", "Sign in", signIn],
  failed: ["This board didn't load.", "Try again", reload],
  "not here": [
    "There's no board here, or nobody has shared it with you.",
    "Your boards",
    () => {
      location.assign(`${HERE}/board`);
    },
  ],
};
const instead = find("#instead", HTMLElement);
const words = find("#instead p", HTMLElement);
const next = find("#instead button", HTMLButtonElement);

const connection = connect();
const id = decodeURIComponent(location.pathname.split("/").at(-1) ?? "");
const one = openOne(connection, id, tell);
const title = titleOf(one.rename);
/** The way back and the title lie there, and the board's own things come below them. */
const { bottom } = find("header", HTMLElement).getBoundingClientRect();
let board: Board | undefined = openBoard(find("#board", HTMLElement), {
  wire: one.wire,
  skin: bones,
  cover: { top: Math.ceil(bottom) },
});
offerAgents(connection);
connection.open();

function tell(seen: Seen): void {
  const isThere = seen.is === "there";
  instead.hidden = isThere;
  if (isThere) {
    document.body.classList.add("there");
    title.show(seen.title, seen.canDraw);
    return;
  }
  const [says, button = "", press = null] = WORDS[seen.is];
  [words.textContent, next.textContent] = [says, button];
  next.hidden = button === "";
  next.onclick = press;
  if (seen.is === "not here") {
    document.body.classList.remove("there");
    title.hide();
    board?.close();
    board = undefined;
  }
}

// What was drawn without a connection is only on this page
window.addEventListener("beforeunload", (event) => {
  if (one.wire.hasUnsent) event.preventDefault();
});
