// What the admin's home shows for each state: a card for each service, or that somebody has no right to any.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw/fill";
import { HOME, goInstead } from "../app";
import { type Service, watchServices } from "./admin";
import Drawing from "./admin-drawing";
import { look } from "./admin-look";
import { type Around, type Open, onDesk, onPhone, sorry } from "./frame-screen";
import { signedOut } from "./nowhere-screen";
import { type OurPage, connection, frame } from "./pages";
import { type Place, type Some, inRows, placesIn } from "./rows";
import { across, isPhone } from "./windows";

const PlaceOf = ({ card }: Place<Service>): Fill<typeof Drawing, "Place"> => ({
  is: card === undefined ? null : "taken",
  Card: {
    to: card === undefined ? "" : `/admin/${card.id}`,
    says: card === undefined ? "" : `${card.name}, Manage entries`,
  },
  "Service name": card?.name ?? "",
});
const Shelf = (some: Some<Service>): Fill<typeof Drawing, "Shelf"> => ({
  Place: each(placesIn(some), PlaceOf),
});
const GrayCard = (_: number): Fill<typeof Drawing, "Gray card"> => ({});
const GrayShelf = ({ all }: Some<number>): Fill<typeof Drawing, "Gray shelf"> => ({
  "Gray card": each(all, GrayCard),
});
/**
 * Nobody knows yet how many there will be. These fill each row, however many have room in it, and what stands
 * below them is still in sight.
 */
const grayFor = (size: number): readonly number[] => (size === 1 ? [1, 2, 3] : [1, 2, 3, 4, 5, 6]);

/** What is the page's own, on a desk as on a phone. */
function cards(around: Around, again: () => void) {
  const { services, who, isSlow } = around;
  const size = across(around);
  const { all, error } = services;
  const without = error !== undefined || who === "too old" ? "failed" : "loading";
  return {
    Main: all?.length === 0 ? "denied" : "allowed",
    All: all === undefined ? without : "filled",
    Shelf: each(all && inRows(all, size), Shelf),
    Loading: isSlow ? "slow" : null,
    "Gray shelf": each(inRows(grayFor(size), size), GrayShelf),
    "Go Home": HOME,
    ...sorry(around, error, again),
  } as const;
}

/** From the first visit on, so whoever comes back sees at once what they may look after by now. */
let watching: ReturnType<typeof watchServices> | undefined;
const again = (): void => {
  watching?.again();
};
const admin: OurPage<"/admin", Open> = {
  tab: "Admin Dashboard",
  skin: ({ puts }) => puts(look),
  follow: () => {
    let isLeaving = false;
    watching ??= watchServices(connection, (services) => {
      frame.set({ services });
    });
    const hear = ({ services: { all = [], isAsking } }: typeof frame.now): void => {
      const [only] = all;
      // One card has nothing to choose from
      if (only === undefined || all.length > 1 || isAsking || isLeaving) return;
      isLeaving = true;
      goInstead(`/admin/${only.id}`);
    };
    const stop = frame.follow(hear);
    hear(frame.now);
    return stop;
  },
  show: (now, set) => {
    if (now.who === "nobody") return signedOut(now);
    const { Main, ...own } = cards(now, again);
    return isPhone(now)
      ? fill(Drawing, "Admin home phone", {
          ...onPhone(now, frame, set),
          Main: { is: Main, ...own },
        })
      : fill(Drawing, "Admin home", { ...onDesk(now, frame, set), Main, ...own });
  },
};
export default admin;
export { look };
