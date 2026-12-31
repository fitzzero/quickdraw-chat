// What code draws into a page before its script is there, such as the tree at home. quickdraw-ui writes that into the HTML
// as an SVG, in the colors of one look. But the HTML is the same in all looks, and has to stay small. So it goes into the
// style sheets of each look, as one picture, with as few letters as possible. Only the build takes this (written.ts).
import type { Filled } from "@fitzzero/quickdraw-ui/draw";
import type { Skin } from "@fitzzero/quickdraw-ui/skin";
import { write } from "@fitzzero/quickdraw-ui/twin";

/** What stands around it, and the only SVG in there. */
const FRAME = /(?<start><div class="qd-sketch"[^>]*>)(?<inside>.*?)<\/div>/gsu;
const SVG =
  /^<svg aria-hidden="true" viewBox="0 0 (?<wide>[\d.]+) (?<high>[\d.]+)"[^>]*>(?<shapes>(?:(?!<svg).)*)<\/svg>$/su;
const SHAPE = /<(?<tag>path|circle)(?<about>[^>]*?)(?:\/>|><\/\k<tag>>)/gu;
/** A sheet in one color has it from here: a gradient that ends as it begins. */
const FROM_ITSELF =
  /<linearGradient id="(?<id>[^"]+)"[^>]*><stop offset="0" stop-color="(?<color>[^"]+)"\/><stop offset="1" stop-color="\k<color>"\/><\/linearGradient>/gu;
function inOneColor(shapes: string): string {
  const colors = new Map(
    [...shapes.matchAll(FROM_ITSELF)].map(([, id = "", color = ""]) => [`url(#${id})`, color]),
  );
  return shapes
    .replaceAll(FROM_ITSELF, "")
    .replaceAll(/url\(#[^)]+\)/gu, (address) => colors.get(address) ?? address)
    .replaceAll(/<defs><\/defs>|<\/?g>/gu, "");
}

/** Half a pixel is fine enough. So all numbers are whole ones, in a picture that is twice as large. */
const whole = (size: string | number): number => Math.round(Number(size) * 2);
/** From point to point by the way between them, and nothing between two numbers where a minus stands. */
function shortWay(way: string): string {
  const parts = way.split(/(?=M)/u).map((part) => {
    const numbers = [...part.matchAll(/-?[\d.]+/gu)].map(([one]) => whole(one));
    let [x = 0, y = 0] = numbers;
    let says = `M${String(x)} ${String(y)}l`;
    for (let k = 2; k < numbers.length; k += 2) {
      const [a = 0, b = 0] = numbers.slice(k, k + 2);
      says += ` ${String(a - x)} ${String(b - y)}`;
      [x, y] = [a, b];
    }
    // Without any way at all, there's still a dot
    return (numbers.length > 2 ? says : `${says} 0 0`) + (part.endsWith("Z") ? "z" : "");
  });
  return parts.join("").replaceAll("l ", "l").replaceAll(" -", "-");
}
interface Shape {
  /** All that says how it looks. */
  readonly look: string;
  readonly way: string;
}
function shapeOf(tag: string, about: string): Shape {
  const says = new Map(
    [...about.matchAll(/ ([\w-]+)="([^"]*)"/gu)].map(([, name = "", value = ""]) => [name, value]),
  );
  const number = (name: string): number => Number(says.get(name) ?? 0);
  const [fill = "none", stroke] = [says.get("fill"), says.get("stroke")];
  if (tag === "circle") {
    // A dot is a line without any length, with round ends
    const look = `stroke="${fill}" stroke-width="${String(whole(number("r") * 2))}"`;
    return { look, way: `M${String(number("cx"))} ${String(number("cy"))}` };
  }
  const look =
    stroke === undefined
      ? `fill="${fill}" stroke="none"`
      : `stroke="${stroke}" stroke-width="${String(whole(number("stroke-width")))}"`;
  return { look, way: says.get("d") ?? "" };
}
/** The same picture in few letters. What follows each other and looks the same is one path. */
function shortSvg(wide: string, high: string, inside: string): string {
  const shapes = inOneColor(inside);
  if (shapes.replaceAll(SHAPE, "") !== "" || shapes.includes("url(#")) {
    throw new Error("Code can only draw lines, sheets and dots in one color into a page's HTML");
  }
  const all: { readonly look: string; readonly ways: string[] }[] = [];
  for (const { groups: { tag = "", about = "" } = {} } of shapes.matchAll(SHAPE)) {
    const { look, way } = shapeOf(tag, about);
    const last = all.at(-1);
    if (last?.look === look) last.ways.push(shortWay(way));
    else all.push({ look, ways: [shortWay(way)] });
  }
  const paths = all.map(({ look, ways }) => `<path ${look} d="${ways.join("")}"/>`).join("");
  const box = `viewBox="0 0 ${String(whole(wide))} ${String(whole(high))}" preserveAspectRatio="none"`;
  const lines = `fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" ${box} ${lines}>${paths}</svg>`;
}
/** In an address, these would mean something else. */
const inAddress = (svg: string): string =>
  svg.replaceAll('"', "'").replaceAll(/[%#<>]/gu, (one) => encodeURIComponent(one));

/** The HTML of a page, and its style sheets. These pictures are rules in one more of those. */
export function writeApart(
  filled: Filled,
  skin: Skin,
): { readonly body: string; readonly head: string } {
  const { body, head } = write(filled, skin);
  const rules: string[] = [];
  const without = body.replaceAll(FRAME, (_, start: string, inside: string, at: number) => {
    const box = [...body.slice(0, at).matchAll(/class="(b\d+)"/gu)].at(-1)?.[1];
    const { wide = "", high = "", shapes } = SVG.exec(inside)?.groups ?? {};
    // Light has an SVG of its own, because it adds to what is below. No picture in a style sheet does that
    if (box === undefined || shapes === undefined) {
      throw new Error("The first picture of a page can't have any light that code draws");
    }
    const picture = `url("data:image/svg+xml,${inAddress(shortSvg(wide, high, shapes))}")`;
    rules.push(`.${box}>.qd-sketch{background:${picture} 0 0/100% 100%}`);
    return `${start}</div>`;
  });
  return { body: without, head: `${head}<style>${rules.join("")}</style>` };
}
