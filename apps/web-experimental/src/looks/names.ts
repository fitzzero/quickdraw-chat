// Which looks the app has, and which one everybody gets who has chosen none. What a look looks like stands in
// a file of its own beside this one, and that comes only to whoever wears it. The build reads this file as it
// is (scripts/written.ts), so it imports nothing.

export type LookName = "bones" | "office" | "quickdraw" | "day" | "book";
interface Named {
  readonly name: string;
  /** It has only this side. Without that, it has both, and goes with the light. */
  readonly side?: "day" | "night";
  /** Another look is its other side. */
  readonly other?: LookName;
  /**
   * The color around the page, and of the bar that a phone's browser has. For the bones, their ink says that. quickdraw-ui
   * takes the same one out of `behind` in the look: what is in the middle of a color that runs.
   */
  readonly around?: string;
  /**
   * The letters that it brings along: how it calls them, and their file, which scripts/build.ts puts there. A browser
   * keeps it for a year, so its name says what is in it.
   */
  readonly letters?: Readonly<Record<string, string>>;
}
/** In the order in which one chooses. */
export const LOOKS: Readonly<Record<LookName, Named>> = {
  bones: { name: "Bones" },
  office: { name: "Office", side: "day", around: "#f4f5f7" },
  quickdraw: { name: "Quickdraw", side: "night", other: "day", around: "#121321" },
  day: { name: "Day", side: "day", other: "quickdraw", around: "#e4e8f8" },
  book: {
    ...{ name: "Book", side: "day", around: "#f5e4c4" },
    letters: {
      "Book large": "chunks/book-large-5bf7e26b.woff2",
      "Book small": "chunks/book-small-d9f16d3d.woff2",
    },
  },
};
export const isLook = (name: string | null): name is LookName =>
  name !== null && Object.hasOwn(LOOKS, name);
export const EACH_LOOK: readonly LookName[] = Object.keys(LOOKS).filter(isLook);

/** What somebody sees who has chosen no look, by day and at night. */
export const USUAL: Readonly<Record<"day" | "night", LookName>> = {
  day: "day",
  night: "quickdraw",
};
