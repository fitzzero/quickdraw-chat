// The page with the list of somebody's boards, at /experimental/board.
import { watch } from "@fitzzero/quickdraw-ui/checks";
import { play } from "@fitzzero/quickdraw-ui/web";
import { HERE, connect, find, reload, signIn } from "../app";
import { dye, keptInk } from "../ink";
import { Boards } from "./boards";
import { boardsScreen } from "./boards-screen";
import { boardsLook } from "./look";

/** Whether `bun run dev` made this page. scripts/build.ts writes it in here. */
declare const WATCHING: boolean;

const connection = connect();
const boards = new Boards(connection);
const page = boardsScreen({
  boards,
  here: HERE,
  open: (id) => {
    location.assign(`${HERE}/board/${id}`);
  },
  signIn,
  reload,
});
const checks = WATCHING
  ? watch((what) => {
      // oxlint-disable-next-line no-console -- where a developer looks
      console.warn(what);
    })
  : undefined;
const ink = keptInk();
dye(ink);
const root = find("#page", HTMLElement);
root.replaceChildren();
play(root, page, { skin: boardsLook(ink), checks });
connection.open();

// Somebody comes back to this page, after they or their agent made a board elsewhere
window.addEventListener("focus", () => {
  boards.refresh();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) boards.refresh();
});
