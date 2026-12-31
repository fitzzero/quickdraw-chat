// Where cards, words and buttons lie on the home page, read from `rectOf` in coordinates that don't move while somebody
// scrolls. When only the scroll offset changes, nothing here has to be worked out anew.
import type { SketchRoom } from "@fitzzero/quickdraw-ui/sketch";
import { FEATURES, WORDS } from "../pages/home-words";

export type BoxRect = readonly [x0: number, y0: number, x1: number, y1: number];

interface InkRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly top: boolean;
}

export interface GroundLayout {
  readonly key: string;
  readonly wide: number;
  readonly high: number;
  readonly isPhone: boolean;
  readonly isBook: boolean;
  readonly cards: readonly BoxRect[];
  readonly inks: readonly InkRect[];
}

interface TextStyle {
  readonly font: string;
  readonly size: number;
  readonly weight: number;
  readonly line: number;
  readonly track: number;
  readonly caps?: boolean;
  readonly middle?: boolean;
}

const SANS = 'Inter, "SF Pro Display", "Segoe UI Variable Display", system-ui, sans-serif';
const SERIF = '"Book large", "Iowan Old Style", Georgia, "Noto Serif", serif';

let measurer: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
function context2d(): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null {
  if (measurer !== undefined) return measurer;
  if (typeof OffscreenCanvas !== "undefined") {
    measurer = new OffscreenCanvas(1, 1).getContext("2d");
    return measurer;
  }
  if (typeof document !== "undefined") {
    measurer = document.createElement("canvas").getContext("2d");
    return measurer;
  }
  measurer = null;
  return null;
}

/** Width of one piece of text in pixels, with a small fallback for tests that run in Node. */
function widthOfText(words: string, style: TextStyle, scale: number): number {
  const shown = style.caps === true ? words.toUpperCase() : words;
  const size = style.size * scale;
  const pen = context2d();
  const track = Math.max(0, shown.length - 1) * style.track * scale;
  const estimate = shown.length * size * (style.caps === true ? 0.66 : 0.56) + track;
  if (pen === null) return estimate;
  pen.font = `${String(style.weight)} ${String(size)}px ${style.font}`;
  const measured = pen.measureText(shown).width + track;
  // Until a serif webfont has arrived, never underestimate a title
  return style.font === SERIF ? Math.max(measured, shown.length * size * 0.52 + track) : measured;
}

/** Cuts a paragraph into the lines that fit its box, and gives back the true rectangle of each line. */
function lineRects(
  words: string,
  box: BoxRect,
  style: TextStyle,
  scale: number,
  top: boolean,
): InkRect[] {
  const [x0, y0, x1, y1] = box;
  const boxWide = Math.max(1, x1 - x0);
  const boxHigh = Math.max(1, y1 - y0);
  const tokens = words.trim().split(/\s+/u).filter(Boolean);
  if (tokens.length === 0) return [];
  const space = widthOfText(" ", style, scale);
  const lines: number[] = [];
  let current = 0;
  for (const token of tokens) {
    const w = widthOfText(token, style, scale);
    if (current === 0) {
      current = w;
    } else if (current + space + w <= boxWide + 2) {
      current += space + w;
    } else {
      lines.push(Math.min(boxWide, current));
      current = w;
    }
  }
  if (current > 0) lines.push(Math.min(boxWide, current));
  const count = lines.length;
  const eachHigh = boxHigh / count;
  return lines.map((lineWide, index) => {
    const padded = Math.min(boxWide, lineWide + 8);
    const left = style.middle === true ? x0 + (boxWide - padded) / 2 : x0;
    const lineTop = y0 + index * eachHigh;
    return {
      x0: left,
      y0: lineTop + eachHigh * 0.08,
      x1: left + padded,
      y1: lineTop + eachHigh * 0.92,
      top,
    };
  });
}

/** How far the home page is scrolled right now, and how high all of it is. */
export function scrollAndKey(
  { rectOf, wide, high }: Pick<SketchRoom, "rectOf" | "wide" | "high">,
  isBook: boolean,
): { readonly scroll: number; readonly high: number; readonly quickKey: string } | undefined {
  const first = rectOf("First screen");
  if (first === undefined) return undefined;
  const padTop = first.x <= 16 ? 72 : 80;
  const scroll = padTop - first.y;
  const end = rectOf("Quick start");
  const pageHigh = end === undefined ? high : end.y + scroll + end.high + padTop;
  const overHigh = rectOf("Over")?.high ?? 18;
  const quickKey = `${String(wide)}:${String(Math.round(pageHigh))}:${isBook ? "b" : "s"}:${String(Math.round(overHigh * 10))}`;
  return { scroll, high: pageHigh, quickKey };
}

function addWhole(inks: InkRect[], box: BoxRect | undefined, top: boolean): void {
  if (box === undefined) return;
  inks.push({ x0: box[0], y0: box[1], x1: box[2], y1: box[3], top });
}

type BoxLookup = (name: string, id?: string) => BoxRect | undefined;

function addPageInks(
  inks: InkRect[],
  boxOf: BoxLookup,
  isBook: boolean,
  isPhone: boolean,
  scale: number,
): void {
  if (!isPhone) addWhole(inks, [0, 0, 248, 142], false);
  addWhole(inks, boxOf("Tree") ?? boxOf("Small tree") ?? boxOf("Large logo"), false);
  for (const name of [
    "Play the demo",
    "View on GitHub",
    "Built with",
    "Terminal",
    "Links",
    "License",
  ]) {
    addWhole(inks, boxOf(name), false);
  }
  const headFont = isBook ? SERIF : SANS;
  const headTrack = isBook ? -1 : -0.5;
  const pageTexts: readonly (readonly [string, string, TextStyle])[] = [
    [
      "Name",
      WORDS.title,
      {
        font: headFont,
        size: isBook ? 52 : 60,
        weight: 800,
        line: 68,
        track: isBook ? -1 : -2,
        middle: true,
      },
    ],
    [
      "Tagline",
      WORDS.tagline,
      { font: SANS, size: 20, weight: 600, line: 28, track: 0, middle: true },
    ],
    [
      "Subtitle",
      WORDS.subtitle,
      { font: SANS, size: 16, weight: 400, line: 25, track: 0, middle: true },
    ],
    [
      "Over",
      WORDS.featuresOverline,
      { font: SANS, size: 12, weight: 600, line: 18, track: 1, caps: true },
    ],
    [
      "Promise",
      WORDS.featuresTitle,
      { font: headFont, size: 26, weight: 700, line: 34, track: headTrack },
    ],
    [
      "Over it",
      WORDS.quickStartOverline,
      { font: SANS, size: 12, weight: 600, line: 18, track: 1, caps: true },
    ],
    [
      "In four commands",
      WORDS.quickStartTitle,
      { font: headFont, size: 26, weight: 700, line: 34, track: headTrack },
    ],
  ];
  for (const [boxName, text, style] of pageTexts) {
    const box = boxOf(boxName);
    if (box !== undefined) inks.push(...lineRects(text, box, style, scale, false));
  }
}

function measureFeatureCards(inks: InkRect[], boxOf: BoxLookup, scale: number): BoxRect[] {
  const cards: BoxRect[] = [];
  const cardFields: readonly (readonly [
    string,
    (f: (typeof FEATURES)[number]) => string,
    TextStyle,
  ])[] = [
    ["Feature title", (f) => f.title, { font: SANS, size: 16, weight: 600, line: 22, track: 0 }],
    ["Short", (f) => f.short, { font: SANS, size: 14, weight: 400, line: 21, track: 0 }],
    [
      "View the code",
      () => WORDS.viewCode,
      { font: SANS, size: 13, weight: 400, line: 18, track: 0 },
    ],
  ];
  for (const feature of FEATURES) {
    const card = boxOf("Feature", feature.id);
    if (card === undefined) continue;
    cards.push(card);
    const sign = boxOf("Sign", feature.id);
    if (sign !== undefined) {
      const iconWide = Math.min(sign[2] - sign[0], (sign[3] - sign[1]) * 1.15);
      addWhole(inks, [sign[0], sign[1], sign[0] + iconWide, sign[3]], true);
    }
    for (const [boxName, readText, style] of cardFields) {
      const fieldBox = boxOf(boxName, feature.id);
      if (fieldBox !== undefined) {
        inks.push(...lineRects(readText(feature), fieldBox, style, scale, true));
      }
    }
  }
  return cards;
}

/** Reads every card, word and button of the home page once, in unscrolled page coordinates. */
export function measureLayout(
  room: Pick<SketchRoom, "rectOf" | "wide" | "high">,
  isBook: boolean,
): { readonly layout: GroundLayout; readonly scroll: number } | undefined {
  const meta = scrollAndKey(room, isBook);
  if (meta === undefined) return undefined;
  const { scroll, high } = meta;
  const boxOf: BoxLookup = (name, id) => {
    const r = room.rectOf(name, id);
    if (r === undefined || r.wide <= 0 || r.high <= 0) return undefined;
    return [r.x, r.y + scroll, r.x + r.wide, r.y + scroll + r.high];
  };
  const scale = Math.max(1, (room.rectOf("Over")?.high ?? 18) / 18);
  const isPhone = room.wide < 700;
  const inks: InkRect[] = [];
  addPageInks(inks, boxOf, isBook, isPhone, scale);
  const cards = measureFeatureCards(inks, boxOf, scale);
  const cardKey = cards
    .map(
      (c) =>
        `${String(Math.round(c[0]))},${String(Math.round(c[1]))},${String(Math.round(c[2] - c[0]))}`,
    )
    .join(";");
  return {
    scroll,
    layout: {
      key: `${meta.quickKey}|${cardKey}`,
      wide: room.wide,
      high,
      isPhone,
      isBook,
      cards,
      inks,
    },
  };
}
