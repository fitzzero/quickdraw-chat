// The style sheets of a page's first picture, out of those that quickdraw-ui writes for it: only what one sees
// there, and what all looks have in common only once. Only the build takes this (written.ts).

export type Rules = readonly string[];
/** By day and at night. */
export type Both<T> = readonly [day: T, night: T];

const [DAY, NIGHT] = ["(prefers-color-scheme:light)", "(prefers-color-scheme:dark)"];
/** A style sheet's rules, each with all that stands in its brackets. */
function rulesIn(sheet: string): string[] {
  const rules: string[] = [];
  let [from, depth] = [0, 0];
  for (const { 0: bracket, index } of sheet.matchAll(/[{}]/gu)) {
    depth += bracket === "{" ? 1 : -1;
    if (depth > 0) continue;
    rules.push(sheet.slice(from, index + 1).trim());
    from = index + 1;
  }
  return rules;
}
/** The boxes that one sees there: their tags, by their classes. What isn't there yet is hidden, with all that is in it. */
type Seen = ReadonlyMap<string, readonly string[]>;
function seenIn(body: string): Seen {
  const seen = new Map<string, string[]>();
  const [ways, hidden]: [boolean[], RegExp] = [[], / hidden[ >]/u];
  for (const [tag, end, name = ""] of body.matchAll(/<(\/?)(\w+)[^>]*>/gu)) {
    const isHidden = ways.at(-1) === true || hidden.test(tag);
    const [, box] = /class="(b\d+)"/u.exec(tag) ?? [];
    if (box !== undefined && !isHidden) seen.set(box, [...(seen.get(box) ?? []), tag]);
    if (end !== "") ways.pop();
    else if (name !== "img" && name !== "input") ways.push(isHidden);
  }
  return seen;
}
/** All rules of a page, out of its `<style>` elements. */
const rulesOf = (head: string): string[] =>
  [...head.matchAll(/<style[^>]*>([^]*?)<\/style>/gu)].flatMap(([, sheet = ""]) => rulesIn(sheet));
/**
 * What a box can be: chosen, the place where somebody is, or out of use. A rule asks for one of them, or for any of some.
 * About a chosen row, quickdraw-ui says `:where(:is(…))`.
 */
const STATE = String.raw`(?:\[(?:aria-\w+|data-on)(?:=\w+)?\]|:disabled)`;
const BOX = new RegExp(
  String.raw`\.(b\d+)(?::(?:is|where)\((?::is\()?(${STATE}(?:,${STATE})*)\)?\)|(${STATE}))?`,
  "gu",
);
/** The same in a tag: ` aria-pressed="true"` for `[aria-pressed=true]`, and ` aria-current=` for `[aria-current]`. */
const inTag = (state: string): string =>
  state
    .replace(/^\[([\w-]+=)(\w+)\]$/u, ' $1"$2"')
    .replace(/^\[([\w-]+)\]$/u, " $1=")
    .replace(":", " ");
/** Whether this is only about boxes that one sees, and about what one of them is. */
const isFor = (seen: Seen, rule: string): boolean =>
  [...rule.matchAll(BOX)].every(([, box = "", some, one]) => {
    const tags = seen.get(box) ?? [];
    const states = (some ?? one)?.split(",").map(inTag);
    return tags.some((tag) => states?.some((state) => tag.includes(state)) ?? true);
  });
/**
 * What follows from letters of another size than the usual one. quickdraw-ui says that once more for the whole page, in
 * blocks of its own that count in letters.
 */
const isAboutLetters = (rule: string): boolean => /^@supports[^]+\dem\b/u.test(rule);

/**
 * What a first picture needs of a page's style sheets: the rules of the boxes that one sees there. The page's
 * script writes all of them itself. Until then, nobody has a menu or a dialog, and nothing answers to a hand.
 */
export function rulesFor(body: string, head: string): Rules {
  const seen = seenIn(body);
  const isNeeded = (rule: string): boolean =>
    !/:hover|:active|canvas:not/u.test(rule) && !isAboutLetters(rule) && isFor(seen, rule);
  return rulesOf(head).filter(isNeeded);
}
/**
 * What it needs besides for whoever has set other letters in their browser. By `#page` these rules count more than all
 * others, wherever those stand.
 */
export function lettersFor(body: string, head: string): string {
  const seen = seenIn(body);
  /** One rule can be for many boxes. */
  const only = (rule: string): string => {
    const from = rule.indexOf("{");
    const boxes = rule.slice(0, from).split(/,(?![^(]*\))/u);
    const those = boxes.filter((box) => isFor(seen, box)).join(",");
    return those === "" ? "" : those + rule.slice(from);
  };
  const blocks = rulesOf(head).filter(isAboutLetters);
  if (blocks.length === 0) throw new Error("quickdraw-ui says nothing about larger letters");
  return blocks
    .map((block) => {
      const from = block.indexOf("{") + 1;
      return `${block.slice(0, from)}#page{${rulesIn(block.slice(from, -1)).map(only).join("")}}}`;
    })
    .join("\n");
}
/** The rules that all of these have, and what each of them has besides. */
export function apart(all: readonly Rules[]): {
  readonly same: Rules;
  readonly others: readonly Rules[];
} {
  const [first = [], ...rest] = all.map((rules) => new Set(rules));
  const same = new Set([...first].filter((rule) => rest.every((rules) => rules.has(rule))));
  return { same: [...same], others: all.map((rules) => rules.filter((rule) => !same.has(rule))) };
}

/** What both have stands there once, and what only the day or the night has in a media query. */
export function inBoth(both: Both<Rules>): string {
  const { same, others } = apart(both);
  const sides = [DAY, NIGHT].map((side, k) => [side, others[k]?.join("\n") ?? ""] as const);
  const only = sides.flatMap(([side, rules]) => (rules === "" ? [] : `@media ${side}{${rules}}`));
  return [...same, ...only].join("\n");
}
