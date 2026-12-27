// Which look somebody has chosen on this device, beside the ink. The bones are always there. Another
// look comes with its own file, and only when somebody wants it.
import type { Ink } from "@fitzzero/quickdraw-ui/skin";
import { dye } from "../ink";
import { bones } from "./bones";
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
  try {
    const kept = localStorage.getItem(KEPT);
    return LOOKS.find(({ id }) => id === kept)?.id ?? "bones";
  } catch {
    // Some browsers keep nothing for some pages
    return "bones";
  }
}
export function keepLook(look: LookName): void {
  try {
    localStorage.setItem(KEPT, look);
  } catch {
    // Then it's for this page only
  }
}

/** Rejects when its file doesn't come. */
export const loadLook = async (look: LookName, ink: Ink): Promise<Puts> =>
  look === "bones" ? bones(ink) : (await import("./quickdraw")).quickdraw;

const css = (color = 0): string => `#${(color >>> 8).toString(16).padStart(6, "0")}`;
/** The glass lies on this, and pages.css has it as well. */
const DARK = "#0f101b";

/** What lies around the page, and what belongs to the browser: its scroll bars, and on a phone its bar. */
export function surround(look: LookName, ink: Ink): void {
  dye(ink);
  const isGlass = look === "quickdraw";
  document.documentElement.classList.toggle("glass", isGlass);
  for (const bar of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const { depths } = bar.media.includes("dark") ? ink.night : ink.day;
    bar.content = isGlass ? DARK : css(depths[0]);
  }
}
