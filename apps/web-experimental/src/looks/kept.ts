// Which look somebody has chosen on this device, and its file, which comes only when somebody wears it.
import { onDevice } from "../storage";
import type { Light } from "./light";
import type { Puts } from "./look";
import { LOOKS, type LookName, isLook } from "./names";

/** `pages.html` asks for the same, before anything is drawn. */
const KEPT = "quickdraw-look";

/** Nothing for whoever goes with what is usual, by day and at night. */
export function keptLook(): LookName | undefined {
  const kept = onDevice.get(KEPT);
  return isLook(kept) ? kept : undefined;
}
export function keepLook(look: LookName | undefined): void {
  if (look === undefined) onDevice.remove(KEPT);
  else onDevice.set(KEPT, look);
}

/** The color of what lies around a page, by day and at night. */
export type Around = readonly [day: string, night: string];
/** A look whose file has come. */
export interface Loaded {
  readonly puts: Puts;
  readonly around: Around;
}
const of = (look: LookName, puts: Puts): Loaded => {
  const { around = "canvas" } = LOOKS[look];
  return { puts, around: [around, around] };
};
const FILES: Readonly<Record<LookName, () => Promise<Loaded>>> = {
  bones: async () => (await import("./bones")).keptBones(),
  office: async () => of("office", (await import("./office")).office),
  quickdraw: async () => of("quickdraw", (await import("./quickdraw")).quickdraw),
};
/** Rejects when its file doesn't come. */
export const loadLook = (look: LookName): Promise<Loaded> => FILES[look]();

/** What lies around the page, and what belongs to the browser: its scroll bars, and on a phone its bar. */
export function surround(look: LookName, light: Light | undefined, [day, night]: Around): void {
  const { dataset, style } = document.documentElement;
  const side = LOOKS[look].side ?? light;
  dataset.look = look;
  if (side === undefined) delete dataset.light;
  else dataset.light = side;
  style.setProperty("--page", `light-dark(${day}, ${night})`);
  for (const bar of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const isForNight = side === undefined ? bar.media.includes("dark") : side === "night";
    bar.content = isForNight ? night : day;
  }
}
