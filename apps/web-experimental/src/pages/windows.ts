// How wide a window is decides which page it shows: one for a phone or one for a desk, and how many
// cards have room beside each other. The HTML of a page has each of them, and its style sheet shows the
// right one before any script. So the script has to ask for the same widths.

interface Wide {
  /** From so many pixels on, up to the next one. */
  readonly from: number;
  readonly isPhone: boolean;
  readonly across: 1 | 2 | 3;
}
export const WINDOWS: readonly Wide[] = [
  { from: 0, isPhone: true, across: 1 },
  { from: 600, isPhone: true, across: 2 },
  { from: 900, isPhone: false, across: 2 },
  { from: 1180, isPhone: false, across: 3 },
];

/** The media query for all windows from the first to the last one of these. */
export function mediaOf(first: number, last: number): string {
  const [from = 0, to] = [WINDOWS[first]?.from, WINDOWS[last + 1]?.from];
  const [least, most] = [
    from > 0 ? [`(min-width:${String(from)}px)`] : [],
    to === undefined ? [] : [`(max-width:${String(to - 0.05)}px)`],
  ];
  return [...least, ...most].join(" and ") || "all";
}
