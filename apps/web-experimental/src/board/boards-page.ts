// The page with the list of somebody's boards, at /board.
import { watch } from "@fitzzero/quickdraw-ui/checks";
import { type Playing, play } from "@fitzzero/quickdraw-ui/web";
import { connect, find, reload, signIn } from "../app";
import type { Puts } from "../looks/look";
import { Worn } from "../looks/worn";
import { Boards } from "./boards";
import { look } from "./boards-look";
import { boardsScreen } from "./boards-screen";

/** Whether `bun run dev` made this page. scripts/build.ts writes it in here. */
declare const WATCHING: boolean;
/** It writes this one into the HTML. */
declare function comeAgain(): Promise<void>;

const connection = connect();
const boards = new Boards(connection);
const page = boardsScreen({
  boards,
  open: (id) => {
    location.assign(`/board/${id}`);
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
let playing: Playing | undefined;
const worn = new Worn((now) => {
  const wear = (puts: Puts): void => playing?.wear(puts(look));
  // Without the file of the other look, it stays as it is
  worn.change(now, wear).catch(() => undefined);
});
worn.puts().then(
  (puts) => {
    const root = find("#page", HTMLElement);
    root.replaceChildren();
    playing = play(root, page, { skin: puts(look), checks });
  },
  () => comeAgain(),
);
connection.open();

// Somebody comes back to this page, after they or their agent made a board elsewhere
window.addEventListener("focus", () => {
  boards.refresh();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) boards.refresh();
});
