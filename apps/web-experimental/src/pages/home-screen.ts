// What the home page shows, and the dialog with the code of one thing that the starter has.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw/fill";
import { type Around, type Open, looks } from "./frame-screen";
import { barOnDesk, barOnPhone } from "./home-bar";
import Drawing from "./home-drawing";
import { look, lookIn } from "./home-look";
import {
  hasBehind,
  light,
  lightUp,
  // ── quickdraw-game:start ──
  overHome,
  watchSnakes,
  // ── quickdraw-game:end ──
  signOn,
} from "./home-sketches";
import {
  BUILT_WITH,
  CODE,
  COMMANDS,
  CORE_NPM_URL,
  FEATURES,
  // ── quickdraw-template:start ──
  FORK,
  // ── quickdraw-template:end ──
  type Feature,
  type Line,
  type Piece,
  TITLE,
  WORDS,
} from "./home-words";
import { type OurPage, type Setter, app, frame } from "./pages";
import { across, isPhone } from "./windows";

interface State extends Open {
  /** The one whose code somebody reads, by its id. */
  readonly reads?: string | undefined;
  /** Somebody has moved a mouse here. */
  readonly hasMouse?: boolean;
  // ── quickdraw-game:start ──
  /** The layer over the cards is ready to draw. */
  readonly hasAbove?: boolean;
  // ── quickdraw-game:end ──
}

/** Some names that stand beside each other. */
interface Some {
  readonly id: number;
  readonly all: readonly string[];
}
/**
 * quickdraw-ui, to go with a later version: a row that goes on in the next line begins each of its lines at the left, and
 * these stand in the middle. So they are cut into rows.
 */
function inRows(all: readonly string[], size: number): Some[] {
  const rows: Some[] = [];
  for (let id = 0; id < all.length; id += size) rows.push({ id, all: all.slice(id, id + size) });
  return rows;
}
const Part = (name: string): Fill<typeof Drawing, "Part"> => name;
const Parts = ({ all }: Some): Fill<typeof Drawing, "Parts"> => ({ Part: each(all, Part) });
const FeatureOf = (
  feature: Feature,
  open: (feature: Feature) => void,
): Fill<typeof Drawing, "Feature"> => ({
  says: `${feature.title}. ${feature.short}`,
  onPress: () => {
    open(feature);
  },
  Sign: feature.sign,
  "Feature title": feature.title,
  Short: feature.short,
  "View the code": WORDS.viewCode,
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
function page(around: Around, open: (feature: Feature) => void) {
  const hasRoomForAll = across(around) > 1;
  return {
    ...signOn(isPhone(around) ? "on a phone" : "on a desk"),
    Name: WORDS.title,
    Tagline: WORDS.tagline,
    Subtitle: WORDS.subtitle,
    // ── quickdraw-game:start ──
    "Play the demo": { to: "/game", says: WORDS.ctaPlay },
    // ── quickdraw-game:end ──
    "View on GitHub": { to: CODE, says: WORDS.ctaGitHub },
    Parts: each(inRows(BUILT_WITH, hasRoomForAll ? BUILT_WITH.length : 3), Parts),
    Over: WORDS.featuresOverline,
    Promise: WORDS.featuresTitle,
    Feature: each(FEATURES, FeatureOf, open),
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
function dialog({ reads }: State, set: Setter<State>) {
  const feature = FEATURES.find(({ id }) => id === reads);
  if (feature === undefined) return null;
  const { sign, title, story, path, source, code } = feature;
  const close = (): void => {
    set(() => ({ reads: undefined }));
  };
  return {
    "Its sign": sign,
    "Its title": title,
    "Its story": story,
    Line: each(code(), LineOf),
    "Where it is": path,
    Close: close,
    "View source": { to: source, says: WORDS.viewSource },
    onClose: close,
  };
}

/** So long nobody has to pull at the edge of the window until the page goes by its new height, in milliseconds. */
const RESTS = 150;
/** Says how high the window is, and once more each time that this has changed. Answers with how to stop. */
function watchHeight(tell: (high: number) => void): () => void {
  let rests: ReturnType<typeof setTimeout> | undefined;
  const now = (): void => {
    tell(innerHeight);
  };
  const soon = (): void => {
    clearTimeout(rests);
    rests = setTimeout(now, RESTS);
  };
  now();
  addEventListener("resize", soon);
  return () => {
    clearTimeout(rests);
    removeEventListener("resize", soon);
  };
}

let read = (_: string): void => undefined;
/** One function for all cards, so none of them runs again for nothing. */
const open = ({ id }: Feature): void => {
  read(id);
};
const home: OurPage<"/", State> = {
  tab: TITLE,
  skin: ({ puts, high }) => puts(lookIn(high)),
  follow: (set) => {
    read = (reads) => {
      set(() => ({ reads }));
    };
    const stops = [
      lightUp(() => {
        set(() => ({ hasMouse: true }));
      }),
      // ── quickdraw-game:start ──
      watchSnakes(() => {
        set(() => ({ hasAbove: true }));
      }),
      // ── quickdraw-game:end ──
      watchHeight((high) => {
        app.set(() => ({ high }));
      }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  },
  show: (now, set) => {
    const own = page(now, open);
    // ── quickdraw-game:start ──
    void now.hasAbove;
    // ── quickdraw-game:end ──
    const over = {
      // ── quickdraw-game:start ──
      Above: overHome(now.reads !== undefined || now.open !== undefined),
      // ── quickdraw-game:end ──
      Looks: { "Each look": looks(now, frame) },
      "One feature": dialog(now, set),
    };
    const lies = now.hasMouse === true || hasBehind() ? { behind: light } : {};
    return isPhone(now)
      ? fill(Drawing, "Home phone", { ...barOnPhone(now, frame, set), Main: own, ...over }, lies)
      : fill(Drawing, "Home", { ...barOnDesk(now, frame, set), ...own, ...over }, lies);
  },
};
export default home;
export { look };
