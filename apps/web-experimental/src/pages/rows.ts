// quickdraw-ui, to go with a later version: no row goes on in the next line by itself. So cards are cut
// into rows, as many as have room beside each other.

/** Some that stand beside each other. */
export interface Some<T> {
  readonly id: number;
  readonly all: readonly T[];
  /** So many more would fit. */
  readonly free: number;
}
export function inRows<T>(all: readonly T[], size: number): Some<T>[] {
  const rows: Some<T>[] = [];
  for (let from = 0; from < all.length; from += size) {
    const some = all.slice(from, from + size);
    rows.push({ id: from, all: some, free: size - some.length });
  }
  return rows;
}

/** Where a card can stand. In the last row, some stay free, so all cards are equally wide. */
export interface Place<T> {
  readonly id: string;
  readonly card: T | undefined;
}
export const placesIn = <T extends { readonly id: string }>({
  all,
  free,
}: Some<T>): readonly Place<T>[] => [
  ...all.map((card) => ({ id: card.id, card })),
  ...Array.from({ length: free }, (_, k) => ({ id: `free ${String(k)}`, card: undefined })),
];
