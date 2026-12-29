// What the admin's home shows for each state: a card for each service, or that somebody has no right to any.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { HOME, goInstead } from "../app";
import type { Code, Framed, Stand } from "./addresses";
import { type Service, watchServices } from "./admin";
import Drawing from "./admin-drawing";
import { look } from "./admin-look";
import type { Around } from "./frame";
import { onDesk, onPhone, sorry } from "./frame-screen";
import { type Place, type Some, inRows, placesIn } from "./rows";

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
const grayFor = (across: number): readonly number[] =>
  across === 1 ? [1, 2, 3] : [1, 2, 3, 4, 5, 6];

/** What is the page's own, on a desk as on a phone. */
function cards(around: Around, again: () => void) {
  const { across, services, who, isSlow } = around;
  const { all, error } = services;
  const without = error !== undefined || who === "too old" ? "failed" : "loading";
  return {
    Main: all?.length === 0 ? "denied" : "allowed",
    All: all === undefined ? without : "filled",
    Shelf: each(all && inRows(all, across), Shelf),
    Loading: isSlow ? "slow" : null,
    "Gray shelf": each(inRows(grayFor(across), across), GrayShelf),
    "Go Home": HOME,
    ...sorry(around, error, again),
  } as const;
}

function adminScreen({ connection, frame }: Stand): Screen<Framed> {
  /** From the first visit on, so whoever comes back sees at once what they may look after by now. */
  let watching: ReturnType<typeof watchServices> | undefined;
  const again = (): void => {
    watching?.again();
  };
  return {
    start: () => ({ around: frame.now }),
    follow: (set) => {
      let isLeaving = false;
      watching ??= watchServices(connection, (services) => {
        frame.set({ services });
      });
      const hear = (around: Around): void => {
        set(() => ({ around }));
        const { all = [], isAsking } = around.services;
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
    show: ({ around }) => {
      const { Main, ...own } = cards(around, again);
      return around.isPhone
        ? fill(Drawing, "Admin home phone", {
            ...onPhone(around, frame),
            Main: { is: Main, ...own },
          })
        : fill(Drawing, "Admin home", { ...onDesk(around, frame), Main, ...own });
    },
  };
}

export const admin: Code = {
  look,
  open: (stand) => {
    const screen = adminScreen(stand);
    return (show) => {
      show(screen);
    };
  },
};
