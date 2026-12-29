// All that somebody can have chosen, for the first picture of each page. Only the build takes this (written.ts).
import { INKS, type Ink, type Skin } from "@fitzzero/quickdraw-ui/skin";
import { groundsOf } from "../ink";
import { FILES } from "../ours";
import { bones } from "./bones";
import { PUTS } from "./every";
import type { Around } from "./kept";
import { type Light, inOneLight } from "./light";
import type { PageLook, Puts } from "./look";
import { EACH_LOOK, LOOKS, type LookName, USUAL } from "./names";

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
/** An ink has both sides, and somebody can have chosen one of them. All three wear the same. */
function boned(ink: Ink): readonly Chosen[] {
  const wears = wornIn(bones(ink));
  return ([undefined, "day", "night"] as const).map((light) => ({
    ...{ name: light === undefined ? ink.name : `${ink.name}.${light}`, look: "bones", light },
    wears,
  }));
}
const DRESSED: readonly Chosen[] = EACH_LOOK.filter((look) => look !== "bones").map((look) => ({
  ...{ name: look, look, light: LOOKS[look].side, wears: wornIn(PUTS[look]) },
}));
export const EACH_CHOICE: readonly Chosen[] = [...INKS.flatMap(boned), ...DRESSED];
/** What everybody else sees in this light. */
export function usualIn(light: Light): Chosen {
  const usual = DRESSED.find(({ look }) => look === USUAL[light]);
  if (usual === undefined) throw new Error("The usual look can't be the bones, which have an ink");
  return usual;
}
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
