// Day or night. It's as the device says, until somebody chooses the other one on this device.
import { type Skin, inDark, inLight } from "@fitzzero/quickdraw-ui/skin";
import { onDevice } from "../storage";

export type Light = "day" | "night";
/** `pages.html` asks for the same, before anything is drawn. */
const KEPT = "quickdraw-light";

/** The one that somebody has chosen, or nothing for whoever goes with the device. */
export function keptLight(): Light | undefined {
  const kept = onDevice.get(KEPT);
  return kept === "day" || kept === "night" ? kept : undefined;
}
export function keepLight(light: Light | undefined): void {
  if (light === undefined) onDevice.remove(KEPT);
  else onDevice.set(KEPT, light);
}

/** The skin in this light alone. Without one it has both, and goes with the device. */
export function inOneLight(skin: Skin, light: Light | undefined): Skin {
  if (light === undefined) return skin;
  return light === "night" ? inDark(skin) : inLight(skin);
}
