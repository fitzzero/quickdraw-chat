// The boxes of the admin's home, beside the frame: how large they are, and what for.
import { APART, inTheMiddle, lookOf, pageTitle, small } from "../looks/look";
import Drawing from "./admin-drawing";

const soft = { job: "soft" } as const;

export const look = lookOf(Drawing, "Admin home", {
  "Admin home.Page.Main.Top": { gap: 4 },
  "Admin home.Page.Main.Top.Admin Dashboard": pageTitle,
  "Admin home.Page.Main.Top.What it's for": soft,
  "Admin home.Page.Main.All": { gap: APART },
  "Admin home.Page.Main.All.Shelf": { pad: 0, gap: APART },
  "Admin home.Page.Main.All.Shelf.Place": { pad: 0 },
  "Admin home.Page.Main.All.Shelf.Place.Card": { pad: 20, gap: 8, round: 18, job: "thing" },
  "Admin home.Page.Main.All.Shelf.Place.Card.Sign": { words: { size: 28, line: 38 } },
  "Admin home.Page.Main.All.Shelf.Place.Card.Service name": {
    ...{ middle: true, words: { size: 16, weight: 600 }, job: "named" },
  },
  "Admin home.Page.Main.All.Shelf.Place.Card.Manage entries": { words: small, ...soft },
  "Admin home.Page.Main.All.Loading": { gap: APART },
  "Admin home.Page.Main.All.Loading.Gray shelf": { pad: 0, gap: APART },
  "Admin home.Page.Main.All.Loading.Gray shelf.Gray card": { pad: 0, round: 18, job: "gray" },
  "Admin home.Page.Main.All.Loading.Slow": { pad: [10, 0], words: small, ...soft },
  "Admin home.Page.Main.All.Failed": { pad: [32, 0], gap: 12 },
  "Admin home.Page.Main.All.Failed.Couldn't load the services": inTheMiddle,
  "Admin home.Page.Main.All.Failed.Why": soft,
  "Admin home.Page.Main.Denied": { gap: 12 },
  "Admin home.Page.Main.Denied.Stop": { words: { size: 44, line: 60 } },
  "Admin home.Page.Main.Denied.Access Denied": inTheMiddle,
  "Admin home.Page.Main.Denied.Go Home": {
    ...{ pad: [8, 20], middle: true, words: { weight: 600 }, job: "first" },
  },
});
