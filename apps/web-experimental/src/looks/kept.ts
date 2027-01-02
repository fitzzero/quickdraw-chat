// Which look somebody has chosen on this device, and its file, which comes only when somebody wears it.
import { FILES } from "../ours";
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
const LOAD: Readonly<Record<LookName, () => Promise<Loaded>>> = {
  bones: async () => (await import("./bones")).keptBones(),
  office: async () => of("office", (await import("./office")).office),
  quickdraw: async () => of("quickdraw", (await import("./quickdraw")).quickdraw),
  day: async () => of("day", (await import("./day")).day),
  book: async () => of("book", (await import("./book")).book),
};
const there = new Map<LookName, Promise<unknown>>();
/** The letters of a look, once. Whoever doesn't get them sees others of their device in their place. */
export function lettersOf(look: LookName): Promise<unknown> {
  const coming =
    there.get(look) ??
    Promise.allSettled(
      Object.entries(LOOKS[look].letters ?? {}).map(([name, file]) => {
        const face = new FontFace(name, `url(${FILES}/${file})`, { weight: "1 1000" });
        document.fonts.add(face);
        return face.load();
      }),
    );
  there.set(look, coming);
  return coming;
}
/** Rejects when its file doesn't come. Its letters come along, or one would see others first. */
export async function loadLook(look: LookName): Promise<Loaded> {
  const [loaded] = await Promise.all([LOAD[look](), lettersOf(look)]);
  return loaded;
}

/**
 * What lies around the page, and what belongs to the browser: its scroll bars, and on a phone its bar. quickdraw-ui does the
 * same for its own pages, but the list of boards isn't one of them (../board/boards-page.ts).
 */
export function surround(look: LookName, light: Light | undefined, [day, night]: Around): void {
  const { dataset, style } = document.documentElement;
  const side = LOOKS[look].side ?? light;
  dataset.wears = look;
  if (side === undefined) delete dataset.light;
  else dataset.light = side;
  style.setProperty("--page", `light-dark(${day}, ${night})`);
  for (const bar of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const isForNight = side === undefined ? bar.media.includes("dark") : side === "night";
    bar.content = isForNight ? night : day;
  }
}
