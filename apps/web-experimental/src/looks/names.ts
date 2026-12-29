// Which looks the app has, and which one everybody gets who has chosen none. What a look looks like stands in
// a file of its own beside this one, and that comes only to whoever wears it. The build reads this file as it
// is (scripts/written.ts), so it imports nothing.

export type LookName = "bones" | "office" | "quickdraw";
interface Named {
  readonly name: string;
  /** It has only this side. Without that, it has both, and goes with the light. */
  readonly side?: "day" | "night";
  /** Another look is its other side. */
  readonly other?: LookName;
  /** The color around the page, and of the bar that a phone's browser has. For the bones, their ink says that. */
  readonly around?: string;
}
/** In the order in which one chooses. */
export const LOOKS: Readonly<Record<LookName, Named>> = {
  bones: { name: "Bones" },
  office: { name: "Office", side: "day", around: "#f4f5f7" },
  quickdraw: { name: "Quickdraw", side: "night", around: "#0f101b" },
};
export const isLook = (name: string | null): name is LookName =>
  name !== null && Object.hasOwn(LOOKS, name);
export const EACH_LOOK: readonly LookName[] = Object.keys(LOOKS).filter(isLook);

/** What somebody sees who has chosen no look, by day and at night. */
export const USUAL: Readonly<Record<"day" | "night", LookName>> = {
  day: "bones",
  night: "bones",
};
