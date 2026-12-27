// What a row of the list says about a board, beside its title.

const list = new Intl.ListFormat("en-GB");
const relative = new Intl.RelativeTimeFormat("en");
const day = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const dayAndYear = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

/** Whose board it is, when it isn't one's own, and who else is on it. */
export function companyOf(owner: string | undefined, others: readonly string[]): string {
  const together = others.length === 0 ? undefined : `with ${list.format(others)}`;
  if (owner !== undefined) return [`${owner}'s`, together].filter(Boolean).join(", ");
  return together?.replace("with", "With") ?? "";
}

/** What it means for these when their board is deleted. */
export const lossOf = (names: readonly string[]): string =>
  `${list.format(names)} ${names.length === 1 ? "loses" : "lose"} it too.`;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const UNITS = [
  ["day", DAY],
  ["hour", 60 * MINUTE],
  ["minute", MINUTE],
] as const;

/** One reads a time at a glance, so no line ends in the middle of it. */
const inOnePiece = (time: string): string => time.replaceAll(" ", "\u00A0");

/** A day, and its year only when it's another one. */
export function dateOf(time: number, now: number): string {
  const isThisYear = new Date(time).getFullYear() === new Date(now).getFullYear();
  return inOnePiece((isThisYear ? day : dayAndYear).format(time));
}

/** How long ago something was. The page's clock may be a little behind the server's. */
export function ago(then: number, now: number): string {
  const passed = now - then;
  if (passed >= 30 * DAY) return dateOf(then, now);
  for (const [unit, size] of UNITS) {
    if (passed >= size) return inOnePiece(relative.format(-Math.floor(passed / size), unit));
  }
  return inOnePiece("Just now");
}
