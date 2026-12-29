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
/** The boxes that one sees there, by their classes. What isn't there yet is hidden, with all that is in it. */
function seenIn(body: string): ReadonlySet<string> {
  const seen = new Set<string>();
  const [ways, hidden]: [boolean[], RegExp] = [[], / hidden[ >]/u];
  for (const [tag, end, name = ""] of body.matchAll(/<(\/?)(\w+)[^>]*>/gu)) {
    const isHidden = ways.at(-1) === true || hidden.test(tag);
    const [, box] = /class="(b\d+)"/u.exec(tag) ?? [];
    if (box !== undefined && !isHidden) seen.add(box);
    if (end !== "") ways.pop();
    else if (name !== "img" && name !== "input") ways.push(isHidden);
  }
  return seen;
}
/**
 * What a first picture needs of a page's style sheets: the rules of the boxes that one sees there. The page's
 * script writes all of them itself. Until then, nobody has a menu or a dialog, and nothing answers to a hand.
 */
export function rulesFor(body: string, head: string): Rules {
  const seen = seenIn(body);
  const isNeeded = (rule: string): boolean =>
    !/:hover|:active|canvas:not/u.test(rule) &&
    [...rule.matchAll(/\.(b\d+)/gu)].every(([, box = ""]) => seen.has(box));
  const sheets = [...head.matchAll(/<style[^>]*>([^]*?)<\/style>/gu)];
  return sheets.flatMap(([, sheet = ""]) => rulesIn(sheet).filter(isNeeded));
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
