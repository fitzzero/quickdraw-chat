// What all pages wear: the look, the ink and the light that somebody has chosen on this device. The frame
// says which ones, because the switches stand on its pages.
import { keptInk } from "../ink";
import type { Around, Frame } from "../pages/frame";
import { keepLook, keptLook, loadLook, surround } from "./kept";
import { inOneLight, keepLight, keptLight } from "./light";
import type { Puts } from "./look";

export class Worn {
  private readonly ink = keptInk();
  private readonly dark = matchMedia("(prefers-color-scheme: dark)");
  private look = keptLook();
  /** Without one, it's as on the device. */
  private light = keptLight();
  /** The file of the look may still be on its way. */
  private puts = loadLook(this.look, this.ink);

  constructor(frame: Frame) {
    const tell = (): void => {
      frame.set({ look: this.look, isNight: this.isNight, isNightOutside: this.dark.matches });
    };
    this.surround();
    this.dark.addEventListener("change", tell);
    tell();
  }

  private get isNight(): boolean {
    return this.light === undefined ? this.dark.matches : this.light === "night";
  }

  /** What is chosen by the time the file of its look is there. */
  public async now(): Promise<Puts> {
    const { puts: coming } = this;
    const puts = await coming;
    return coming === this.puts ? (page) => inOneLight(puts(page), this.light) : this.now();
  }

  /** Somebody may have chosen something else. `wear` puts it on the page, as soon as its file is there. */
  public async change({ look, isNight }: Around, wear: (puts: Puts) => void): Promise<void> {
    if (look === this.look && isNight === this.isNight) return;
    if (look !== this.look) {
      this.look = look;
      keepLook(look);
      this.puts = loadLook(look, this.ink);
    }
    if (isNight !== this.isNight) {
      // Whoever chooses what the device says anyway goes with it again from now on
      this.light = isNight === this.dark.matches ? undefined : isNight ? "night" : "day";
      keepLight(this.light);
    }
    const { puts: coming } = this;
    const puts = await this.now();
    // By now, it can be another one
    if (coming !== this.puts) return;
    this.surround();
    wear(puts);
  }

  private surround(): void {
    surround(this.look, this.ink, this.light);
  }
}
