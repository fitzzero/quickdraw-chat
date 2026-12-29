// The page of one board, at /board/<id>. quickdraw-ui draws the board in the
// whole window, and puts our title, "Share" and "Agents" into its upper corners.
// Where there's no board, a few words stand there (board.html).
import { bones } from "@fitzzero/quickdraw-ui/skin";
import { type Board, openBoard } from "@fitzzero/quickdraw-ui/web/board";
import { connect, find, reload, signIn } from "../app";
import { dye, keepInk, keptInk } from "../ink";
import { offerAgents } from "./agents";
import { type OneBoard, type Seen, openOne } from "./board";
import { cornersOf } from "./corners";
import { type AtDoor, Door } from "./door";
import { offerShare } from "./share";
import { titleOf } from "./title";

/** What stands there instead of a board, and what one can do then. */
const WORDS: Readonly<
  Record<
    Exclude<Seen["is"], "there" | "not here" | "somebody else"> | AtDoor,
    readonly [says: string, button?: string, press?: () => void]
  >
> = {
  connecting: ["Connecting…"],
  waiting: [
    "The server has no room for another open board right now. It helps to close one that you have open somewhere else. This page goes on by itself.",
  ],
  "signed out": ["You are signed out.", "Sign in", signIn],
  failed: ["This board didn't load.", "Try again", reload],
  deleted: [
    "This board was deleted.",
    "Your boards",
    () => {
      location.assign("/board");
    },
  ],
  closed: ["This board isn't shared with you, or there's none here.", "Knock", knock],
  knocked: [
    "Whoever can let you in sees that you're here, if they're at the board. Then this page opens by itself.",
  ],
  nobody: ["Nobody has opened yet.", "Knock again", knock],
  unheard: ["That didn't work. Try again in a minute.", "Knock", knock],
};
const instead = find("#instead", HTMLElement);
const words = find("#instead p", HTMLElement);
const next = find("#instead button", HTMLButtonElement);
/** Says at the edge of a board that is there why something doesn't go out. */
const waits = find("#waits", HTMLElement);
const NO_MORE =
  "The server has no room for more right now. What you draw is kept here, and goes out by itself. It helps to close another board that you have open.";

const connection = connect();
const id = decodeURIComponent(location.pathname.split("/").at(-1) ?? "");
/** What this page has at the board, for as long as it's there. */
let there: { readonly one: OneBoard; readonly board: Board } | undefined;
/** The closed door, where it waits instead. */
let door: Door | undefined;
const title = titleOf(async (name) => {
  await there?.one.rename(name);
});
const share = offerShare(connection, id);
const agents = offerAgents(connection);
const corners = cornersOf();
dye(keptInk());
come();
connection.open();

/** Comes to the board: at first, and again when somebody lets this person in. */
function come(): void {
  const one = openOne(connection, id, tell);
  const board = openBoard(find("#board", HTMLElement), {
    wire: one.wire,
    skin: bones,
    ink: keptInk(),
    onInk: (ink) => {
      keepInk(ink);
      dye(ink);
    },
    corners,
  });
  there = { one, board };
}

function tell(seen: Seen): void {
  const isThere = seen.is === "there";
  instead.hidden = isThere;
  share(isThere && seen.canShare);
  waits.textContent = isThere && seen.isWaiting === true ? NO_MORE : "";
  if (isThere) {
    document.body.classList.add("there");
    title.show(seen.title, seen.canDraw);
    void prepareToTry();
    return;
  }
  if (seen.is === "connecting" || seen.is === "waiting" || seen.is === "failed") {
    say(seen.is);
    return;
  }
  leave();
  if (seen.is === "not here") {
    door = new Door(connection, id, { onOpen: come, show: say });
    return;
  }
  agents.close();
  if (seen.is === "somebody else") reload();
  else say(seen.is);
}

/**
 * What trying a page takes. The board itself asks for it when somebody wants to, but a page stays
 * open for days, and after a deploy that file has another name.
 */
async function prepareToTry(): Promise<void> {
  await import("@fitzzero/quickdraw-ui/web/try").catch(() => undefined);
}

/** Nothing of the board stays on this page. What was drawn here and hasn't arrived is lost. */
function leave(): void {
  document.body.classList.remove("there");
  title.hide();
  there?.board.close();
  there?.one.close();
  there = undefined;
}

function say(what: keyof typeof WORDS): void {
  const [says, button = "", press = null] = WORDS[what];
  [words.textContent, next.textContent] = [says, button];
  next.hidden = button === "";
  next.onclick = press;
}

function knock(): void {
  void door?.knock();
}

// Whoever closes a board makes room for another one. A page that the browser keeps for the way back can
// still go on, so it says nothing
window.addEventListener("pagehide", ({ persisted }) => {
  if (!persisted) there?.one.wire.close();
});

// What was drawn or said without a connection is only on this page
window.addEventListener("beforeunload", (event) => {
  if (there?.one.wire.hasUnsent === true) event.preventDefault();
});
