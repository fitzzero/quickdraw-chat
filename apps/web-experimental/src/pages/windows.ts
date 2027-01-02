// From how wide on a window gets another page: one for a phone or one for a desk, and how much has room beside
// each other. The HTML of a page has each of them, and its style sheet shows the right one before any script. So
// quickdraw-ui has to go by the same widths.
export const WIDTHS = [600, 900, 1180] as const;

/** The build writes each page for a window that is so many pixels high. Until its script is there, CSS knows better. */
export const HIGH = 800;

/** What a page knows of its window: the largest of these widths that it has, or 0. */
interface InWindow {
  readonly here: { readonly wide: number };
}
export const isPhone = ({ here: { wide } }: InWindow): boolean => wide < 900;
/** So many things as wide as a card have room beside each other, more or less. Cards themselves wrap by their own width. */
export const across = ({ here: { wide } }: InWindow): 1 | 2 | 3 =>
  wide < 600 ? 1 : wide < 1180 ? 2 : 3;

/** Where each window begins, and the media query for all of them from the first to the last one of these. */
export const FROM: readonly number[] = [0, ...WIDTHS];
export function mediaOf(first: number, last: number): string {
  const [from = 0, to] = [FROM[first], FROM[last + 1]];
  const [least, most] = [
    from > 0 ? [`(min-width:${String(from)}px)`] : [],
    to === undefined ? [] : [`(max-width:${String(to - 0.05)}px)`],
  ];
  return [...least, ...most].join(" and ") || "all";
}
