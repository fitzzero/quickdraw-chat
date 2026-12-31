// What all pages wear: the look, the ink and the light that somebody has chosen on this device. The frame
// says which ones, because the switches stand on its pages.
import { type Loaded, keepLook, keptLook, loadLook, surround } from "./kept";
import { type Light, inOneLight, keepLight, keptLight } from "./light";
import type { Puts } from "./look";
import { LOOKS, type LookName, USUAL } from "./names";
import { type Place, lastPress } from "./pressed";

/** What a page knows of it. */
export interface Wearing {
  readonly look: LookName;
  /** Whether it's dark on the pages, and on the device. */
  readonly isNight: boolean;
  readonly isNightOutside: boolean;
}
/** Puts a look on the page. With `from`, it comes as a wave from there. */
export type Wear = (puts: Puts, from?: Place) => void;
/** A look that is on, or on its way. */
interface Put {
  readonly look: LookName;
  readonly light: Light | undefined;
  readonly file: Promise<Loaded>;
}
const lightIf = (isNight: boolean): Light => (isNight ? "night" : "day");

export class Worn {
  private readonly dark = matchMedia("(prefers-color-scheme: dark)");
  private isDark = this.dark.matches;
  /** Without one, it's the usual look. */
  private chosen = keptLook();
  /** Without one, it's as on the device. */
  private light = keptLight();
  private put: Put;
  /** Where somebody has pressed for the look that is on its way. Without that, it doesn't come from anywhere. */
  private from: Place | undefined;

  /** `tell` hears of every other look, and of another light on the device. */
  constructor(private readonly tell: (now: Wearing) => void) {
    this.dark.addEventListener("change", ({ matches }) => {
      this.isDark = matches;
      tell(this.now);
    });
    const { look, light } = this;
    this.put = { look, light, file: loadLook(look) };
    // Whoever asks for the look hears that its file doesn't come
    this.surround(this.put).catch(() => undefined);
  }

  public get now(): Wearing {
    const { look, isDark } = this;
    const side = LOOKS[look].side ?? this.side;
    return { look, isNight: side === "night", isNightOutside: isDark };
  }
  private get side(): Light {
    return this.light ?? lightIf(this.isDark);
  }
  private get look(): LookName {
    return this.chosen ?? USUAL[this.side];
  }

  /** What is chosen by the time the file of its look is there. */
  public async puts(): Promise<Puts> {
    const { put } = this;
    const { puts } = await put.file;
    return put === this.put ? (page) => inOneLight(puts(page), put.light) : this.puts();
  }

  /**
   * Somebody may have chosen something else, or their device has another light. `wear` puts that on the page, as soon
   * as its file is there. A look that somebody has pressed comes `from` there, and all else comes by itself.
   */
  public async change(wanted: Wearing, wear: Wear): Promise<void> {
    const { now } = this;
    if (wanted.look !== now.look) {
      this.choose(wanted.look);
      this.from = lastPress();
    } else if (wanted.isNight !== now.isNight) {
      this.turn(lightIf(wanted.isNight));
      this.from = undefined;
    }
    const { look, light, put } = this;
    if (look === put.look && light === put.light) return;
    const mine = { look, light, file: look === put.look ? put.file : loadLook(look) };
    this.put = mine;
    this.tell(this.now);
    const puts = await this.puts();
    // By now, it can be another one
    if (mine !== this.put) return;
    const { from } = this;
    this.from = undefined;
    await this.surround(mine);
    wear(puts, from);
  }
  /** Whoever chooses what they would see anyway goes with the usual look again from now on. */
  private choose(look: LookName): void {
    this.chosen = look === USUAL[this.side] ? undefined : look;
    keepLook(this.chosen);
  }
  /** Whoever chooses what the device says anyway goes with it again from now on. */
  private turn(light: Light): void {
    const { other } = LOOKS[this.look];
    this.light = light === lightIf(this.isDark) ? undefined : light;
    keepLight(this.light);
    if (other !== undefined) this.choose(other);
  }

  private async surround({ look, light, file }: Put): Promise<void> {
    surround(look, light, (await file).around);
  }
}
