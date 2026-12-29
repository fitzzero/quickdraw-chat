// The ink of the pages here: the one that somebody has chosen at a board, on this device. An
// ink has a few colors for the day and a few for the night, and quickdraw-ui knows them all.
import { type Color, type Ink, INKS, type Shades, ink } from "@fitzzero/quickdraw-ui/skin";
import { onDevice } from "./storage";

const KEPT = "quickdraw-ink";

/** The one that somebody has chosen, or the usual one. */
export function keptInk(): Ink {
  const name = onDevice.get(KEPT);
  return INKS.find((one) => one.name === name) ?? ink("bone");
}

export function keepInk({ name }: Ink): void {
  onDevice.set(KEPT, name);
}

const css = (color: Color): string => `#${color.toString(16).padStart(8, "0")}`;

/** The color of a page, by day and at night. Nobody sees through it. */
export const groundsOf = ({ day, night }: Ink): readonly [day: string, night: string] => [
  css(day.depths[0] ?? 0).slice(0, 7),
  css(night.depths[0] ?? 0).slice(0, 7),
];

/** Gives the style sheet of a page its colors, such as `var(--ground)`. They're those of the board's own bars. */
export function dye({ day, night }: Ink): void {
  const both = (of: (shades: Shades) => Color | undefined): string =>
    `light-dark(${css(of(day) ?? 0)}, ${css(of(night) ?? 0)})`;
  const colors = {
    ground: both(({ board }) => board.fill),
    page: both(({ depths }) => depths[0]),
    raised: `light-dark(${css(day.depths[0] ?? 0)}, ${css(night.depths[1] ?? 0)})`,
    edge: both(({ line }) => line),
    ink: both((shades) => shades.ink),
    hand: both(({ board }) => board.hand),
    press: both(({ press }) => press.fill),
    "press-edge": both(({ press }) => press.edge),
    "press-ink": both(({ press }) => press.ink),
  };
  for (const [name, color] of Object.entries(colors)) {
    document.documentElement.style.setProperty(`--${name}`, color);
  }
}
