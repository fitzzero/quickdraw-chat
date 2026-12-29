// What the home page shows, and the dialog with the code of one thing that the starter has.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import { CODE, LOGO } from "../standard";
import type { Code } from "./addresses";
import type { Around, Frame } from "./frame";
import { looks, onDesk, onPhone } from "./frame-screen";
import Drawing from "./home-drawing";
import { look } from "./home-look";
import {
  BUILT_WITH,
  COMMANDS,
  CORE_NPM_URL,
  FEATURES,
  // ── quickdraw-template:start ──
  FORK,
  // ── quickdraw-template:end ──
  type Feature,
  type Line,
  type Piece,
  WORDS,
} from "./home-words";

interface State {
  readonly around: Around;
  /** The one whose code somebody reads. */
  readonly open: { readonly feature: Feature; readonly lines: readonly Line[] } | undefined;
}
/** Some that stand beside each other. */
interface Some<T> {
  readonly id: number;
  readonly all: readonly T[];
  /** So many more would fit. */
  readonly free: number;
}
/** quickdraw-ui, to go with a later version: no row goes on in the next line by itself. */
function inRows<T>(all: readonly T[], size: number): Some<T>[] {
  const rows: Some<T>[] = [];
  for (let from = 0; from < all.length; from += size) {
    const some = all.slice(from, from + size);
    rows.push({ id: from, all: some, free: size - some.length });
  }
  return rows;
}

const Part = (name: string): Fill<typeof Drawing, "Part"> => name;
const Parts = ({ all }: Some<string>): Fill<typeof Drawing, "Parts"> => ({ Part: each(all, Part) });
/** Where a card can stand. In the last row, some stay free. */
interface Place {
  readonly id: string;
  readonly feature: Feature | undefined;
}
const PlaceOf = (
  { feature }: Place,
  open: (feature: Feature) => void,
): Fill<typeof Drawing, "Place"> => ({
  is: feature === undefined ? null : "taken",
  Feature: {
    says: feature === undefined ? "" : `${feature.title}. ${feature.short}`,
    onPress: () => {
      if (feature !== undefined) open(feature);
    },
  },
  Sign: feature?.sign ?? "",
  "Feature title": feature?.title ?? "",
  Short: feature?.short ?? "",
  "View the code": WORDS.viewCode,
});
const Shelf = (
  { all, free }: Some<Feature>,
  open: (feature: Feature) => void,
): Fill<typeof Drawing, "Shelf"> => ({
  Place: each(
    [
      ...all.map((feature): Place => ({ id: feature.id, feature })),
      ...Array.from(
        { length: free },
        (_, k): Place => ({ id: `free ${String(k)}`, feature: undefined }),
      ),
    ],
    PlaceOf,
    open,
  ),
});
const Command = (words: string): Fill<typeof Drawing, "Command"> => ({ Types: words });

const PieceOf = ({ kind, says }: Piece): Fill<typeof Drawing, "Piece"> => ({
  is: kind,
  ...{
    Plain: says,
    Comment: says,
    String: says,
    Keyword: says,
    Number: says,
    Type: says,
    Fn: says,
  },
});
const LineOf = ({ pieces }: Line): Fill<typeof Drawing, "Line"> => ({
  Piece: each(pieces, PieceOf),
});

/** The page itself, on a desk as on a phone. */
function page({ around }: State, open: (feature: Feature) => void) {
  const { across } = around;
  return {
    "Large logo": LOGO,
    Name: WORDS.title,
    Tagline: WORDS.tagline,
    Subtitle: WORDS.subtitle,
    // ── quickdraw-game:start ──
    "Play the demo": { to: "/game", says: WORDS.ctaPlay },
    // ── quickdraw-game:end ──
    "View on GitHub": { to: CODE, says: WORDS.ctaGitHub },
    Parts: each(inRows(BUILT_WITH, across === 1 ? 3 : BUILT_WITH.length), Parts),
    Over: WORDS.featuresOverline,
    Promise: WORDS.featuresTitle,
    Shelf: each(inRows(FEATURES, across), Shelf, open),
    "Over it": WORDS.quickStartOverline,
    "In four commands": WORDS.quickStartTitle,
    Command: each(COMMANDS, Command),
    // ── quickdraw-template:start ──
    Then: WORDS.quickStartForkHint,
    "Fork command": FORK,
    // ── quickdraw-template:end ──
    Source: { to: CODE, says: WORDS.footerGitHub },
    Core: { to: CORE_NPM_URL, says: WORDS.footerCore },
    License: WORDS.footerNote,
  } as const;
}
function dialog({ open }: State, set: Setter<State>) {
  if (open === undefined) return null;
  const { sign, title, story, path, source } = open.feature;
  const close = (): void => {
    set(() => ({ open: undefined }));
  };
  return {
    "Its sign": sign,
    "Its title": title,
    "Its story": story,
    Line: each(open.lines, LineOf),
    "Where it is": path,
    Close: close,
    "View source": { to: source, says: WORDS.viewSource },
    onClose: close,
  };
}

function homeScreen(frame: Frame): Screen<State> {
  // One function for all cards, so none of them runs again for nothing
  let open = (_: Feature): void => undefined;
  return {
    start: () => ({ around: frame.now, open: undefined }),
    follow: (set) => {
      open = (feature) => {
        set(() => ({ open: { feature, lines: feature.code() } }));
      };
      return frame.follow((around) => {
        set(() => ({ around }));
      });
    },
    show: (now, set) => {
      const { around } = now;
      const own = page(now, open);
      const over = {
        Looks: { "Each look": looks(around, frame) },
        "One feature": dialog(now, set),
      };
      return around.isPhone
        ? fill(Drawing, "Home phone", { ...onPhone(around, frame), Main: own, ...over })
        : fill(Drawing, "Home", { ...onDesk(around, frame), ...own, ...over });
    },
  };
}

export const home: Code = {
  look,
  open: ({ frame }) => {
    const screen = homeScreen(frame);
    return (show) => {
      show(screen);
    };
  },
};
