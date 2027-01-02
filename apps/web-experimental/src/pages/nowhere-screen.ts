// An address that no page has, and one that's only for whoever is signed in.
import { fill } from "@fitzzero/quickdraw-ui/draw/fill";
import { HOME, SIGN_IN_AT } from "../app";
import { type Open, onDesk, onPhone } from "./frame-screen";
import Drawing from "./nowhere-drawing";
import { look } from "./nowhere-look";
import { type OurPage, frame } from "./pages";
import { isPhone } from "./windows";

type Nothing = OurPage<string, Open>;
const nothing = (tab: string, is: "nowhere" | "signed out", start: () => Open): Nothing => ({
  tab,
  skin: ({ puts }) => puts(look),
  start,
  show: (now, set) => {
    const own = { Nothing: is, "Go Home": HOME, "To the sign-in": SIGN_IN_AT };
    return isPhone(now)
      ? fill(Drawing, "Not here phone", { ...onPhone(now, frame, set), Main: own })
      : fill(Drawing, "Not here", { ...onDesk(now, frame, set), ...own });
  },
});
const nowhere = nothing("Not Found", "nowhere", () => ({}));
export default nowhere;
export { look };

let open: Open["open"];
const locked = nothing("Sign In Required", "signed out", () => ({ open }));
/**
 * In the place of each page that's only for whoever is signed in. Before the server says who that is, somebody can have
 * opened the menu, and that stays open.
 */
export function signedOut(now: Open): Nothing {
  ({ open } = now);
  return locked;
}
