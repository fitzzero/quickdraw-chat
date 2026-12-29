// The page with the list of somebody's boards, at /board.
import { watch } from "@fitzzero/quickdraw-ui/checks";
import { type Playing, play } from "@fitzzero/quickdraw-ui/web";
import { connect, find, reload, signIn } from "../app";
import { type Dev, GoingOn } from "../dev/going-on";
import type { Puts } from "../looks/look";
import { Worn } from "../looks/worn";
import { Boards } from "./boards";
import { look } from "./boards-look";
import { boardsScreen } from "./boards-screen";

/** Whether `bun run dev` made this page. The build writes it in here. */
declare const WATCHING: boolean;
/** It writes this one into the HTML, and `bun run dev` the other one as well (../dev/changes.ts). */
declare function comeAgain(): Promise<void>;
declare const dev: Dev;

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
const wear = (puts: Puts): void => playing?.wear(puts(look));
const wornNow = (): Worn =>
  new Worn((now) => {
    // Without the file of the other look, it stays as it is
    worn.change(now, wear).catch(() => undefined);
  });
let worn = wornNow();
const going = WATCHING ? new GoingOn() : undefined;
worn.puts().then(
  (puts) => {
    const root = find("#page", HTMLElement);
    root.replaceChildren();
    const its = WATCHING && going ? going.screen(page, look) : page;
    playing = play(root, its, { skin: puts(look), checks, at: WATCHING ? going?.at : undefined });
  },
  () => comeAgain(),
);
if (WATCHING && going) {
  dev.leave = () => {
    going.store(playing?.place());
  };
  // Only its look comes late, so nothing else can be another one here
  dev.goOn = async () => {
    worn = wornNow();
    wear(await worn.puts());
  };
}
connection.open();

// Somebody comes back to this page, after they or their agent made a board elsewhere
window.addEventListener("focus", () => {
  boards.refresh();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) boards.refresh();
});
