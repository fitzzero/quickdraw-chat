// Which look somebody has chosen on this device, beside the ink. The bones are always there. Another
// look comes with its own file, and only when somebody wants it.
import type { Ink } from "@fitzzero/quickdraw-ui/skin";
import { dye } from "../ink";
import { onDevice } from "../storage";
import { bones } from "./bones";
import type { Light } from "./light";
import type { Puts } from "./look";

const KEPT = "quickdraw-look";
interface Choice {
  readonly id: "bones" | "quickdraw";
  readonly name: string;
}
export type LookName = Choice["id"];
export const LOOKS: readonly Choice[] = [
  { id: "bones", name: "Bones" },
  { id: "quickdraw", name: "Quickdraw" },
];

/** `pages.html` asks for the same, before anything is drawn. */
export function keptLook(): LookName {
  const kept = onDevice.get(KEPT);
  return LOOKS.find(({ id }) => id === kept)?.id ?? "bones";
}
export function keepLook(look: LookName): void {
  onDevice.set(KEPT, look);
}

/** Rejects when its file doesn't come. */
export const loadLook = async (look: LookName, ink: Ink): Promise<Puts> =>
  look === "bones" ? bones(ink) : (await import("./quickdraw")).quickdraw;

const css = (color = 0): string => `#${(color >>> 8).toString(16).padStart(6, "0")}`;
/** The glass lies on this, and pages.css has it as well. */
const DARK = "#0f101b";

/** The color of the bar that a phone's browser has, by day and at night. The build writes it into the HTML, too. */
export const barsIn = (
  look: LookName,
  { day, night }: Ink,
): readonly [day: string, night: string] =>
  look === "quickdraw" ? [DARK, DARK] : [css(day.depths[0]), css(night.depths[0])];

/** What lies around the page, and what belongs to the browser: its scroll bars, and on a phone its bar. */
export function surround(look: LookName, ink: Ink, light: Light | undefined): void {
  dye(ink);
  const { classList, dataset } = document.documentElement;
  classList.toggle("glass", look === "quickdraw");
  if (light === undefined) delete dataset.light;
  else dataset.light = light;
  const [day, night] = barsIn(look, ink);
  for (const bar of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const isForNight = light === undefined ? bar.media.includes("dark") : light === "night";
    bar.content = isForNight ? night : day;
  }
}
