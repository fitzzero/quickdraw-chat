// Every look at once. Only the build takes this (written.ts), and the lab: any other page loads the one look
// that somebody wears (kept.ts).
import { INKS, type Ink, type Skin } from "@fitzzero/quickdraw-ui/skin";
import { groundsOf, keptInk } from "../ink";
import { FILES } from "../ours";
import { bones } from "./bones";
import { book } from "./book";
import { day } from "./day";
import type { Around } from "./kept";
import { type Light, inOneLight } from "./light";
import type { PageLook, Puts } from "./look";
import { EACH_LOOK, LOOKS, type LookName, USUAL } from "./names";
import { office } from "./office";
import { quickdraw } from "./quickdraw";

export const PUTS: Readonly<Record<LookName, Puts>> = {
  bones: bones(keptInk()),
  office,
  quickdraw,
  day,
  book,
};

/** A look, or the bones in one ink, as somebody has chosen it. */
export interface Chosen {
  /** So the style sheets of its first picture are called, such as "office", "blue" or "blue.night". */
  readonly name: string;
  readonly look: LookName;
  /** The side that it has, or that somebody has chosen for it. */
  readonly light: Light | undefined;
  /** What a page wears in this light. */
  readonly wears: (page: PageLook, light: Light) => Skin;
}
const wornIn =
  (puts: Puts): Chosen["wears"] =>
  (page, light) =>
    inOneLight(puts(page), light);
const boned = (ink: Ink, light: Light | undefined): Chosen => ({
  ...{ name: light === undefined ? ink.name : `${ink.name}.${light}`, look: "bones", light },
  wears: wornIn(bones(ink)),
});
const chosen = (look: LookName): Chosen => ({
  ...{ name: look, look, light: LOOKS[look].side, wears: wornIn(PUTS[look]) },
});
/** All that somebody can have chosen. */
export const EACH_CHOICE: readonly Chosen[] = [
  ...INKS.flatMap((ink) => [boned(ink, undefined), boned(ink, "day"), boned(ink, "night")]),
  ...EACH_LOOK.filter((look) => look !== "bones").map(chosen),
];
/** What everybody else sees. */
export const USUAL_CHOICE: Readonly<Record<Light, Chosen>> = {
  day: chosen(USUAL.day),
  night: chosen(USUAL.night),
};
/** The letters that a look brings along, for a first picture. */
export const lettersIn = ({ look }: Chosen): readonly string[] =>
  Object.entries(LOOKS[look].letters ?? {}).map(
    ([name, file]) =>
      `@font-face{font-family:"${name}";src:url(${FILES}/${file}) format("woff2");font-weight:1 1000;font-display:block}`,
  );
/** The colors around a page in each ink, for the script that is in all HTML (scripts/looks.ts). */
export const INK_GROUNDS: Readonly<Record<string, Around>> = Object.fromEntries(
  INKS.map((ink) => [ink.name, groundsOf(ink)]),
);
/**
 * All that the HTML of a page says about its look is which one is on. A script in there does the same for
 * whoever has another one (scripts/looks.ts).
 */
export const unnamed = (body: string, look: LookName): string =>
  body
    .replaceAll(' aria-pressed="true"', "")
    .replaceAll(`"Look: ${LOOKS[look].name}"`, '"Look"')
    .replaceAll(`>${LOOKS[look].name}</p>`, "></p>");
