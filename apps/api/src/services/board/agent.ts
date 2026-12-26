/**
 * A board in words, for an agent: it reads and writes text, and quickdraw-ui
 * says what the text means. Here is only what an agent has to know besides the
 * drawing: who is there, the remarks, and what the others have done.
 */

import { short, type Tree, writeText } from "@fitzzero/quickdraw-ui/bones";
import type { Hand, Kept, Room, Who } from "@fitzzero/quickdraw-ui/board";

/** Somebody at a board, and what their hand does. */
export type Other = Hand & { readonly by: Who };

/** What somebody has done, in a line. */
function told({ stroke: { by, beside }, did }: Kept): string {
  const remarks = (beside?.notes ?? []).map(({ says, on }) => {
    if (says === null) return "took a remark away";
    return `says${on === undefined ? "" : ` at ${on}`}: "${says}"`;
  });
  return `${by.name}: ${[...did.map(({ says }) => says), ...remarks].join("; ")}`;
}

/** One page of a drawing, or undefined when it has no such page. */
function pageOf({ boxes, arrows }: Tree, name: string): Tree | undefined {
  const page = boxes.find((box) => box.name === name);
  if (page === undefined) return undefined;
  const isHere = (address: string): boolean => address.split(".")[0] === name;
  return { boxes: [page], arrows: arrows.filter(({ from, to }) => isHere(from) && isHere(to)) };
}

/** Everything an agent sees when it looks at a board, or at one page of it. */
export function lookAt(room: Room, title: string, others: readonly Other[], page?: string): string {
  const { tree, notes } = room;
  const shown = page === undefined ? tree : pageOf(tree, page);
  if (shown === undefined) {
    return `There's no page "${String(page)}". The pages are: ${tree.boxes.map(({ name }) => name).join(", ")}`;
  }
  const names = new Set(others.map(({ by }) => by.name));
  const selected = others.flatMap(({ by, box }) =>
    box === undefined ? [] : [`${by.name} has selected ${short(tree, box)}`],
  );
  const remarks = [...notes.values()].map(
    ({ by, on, says }) => `  ${by ?? "Somebody"}${on === undefined ? "" : ` at ${on}`}: "${says}"`,
  );
  const text = writeText(shown).trimEnd();
  return [
    `The board "${title}"${page === undefined ? "" : `, only its page ${page}`}`,
    ...(names.size > 0 ? [`Here: ${[...names].join(", ")}`] : []),
    ...selected,
    ...(remarks.length > 0 ? ["Remarks:", ...remarks] : []),
    "",
    text === "" ? "(It's empty.)" : text,
  ].join("\n");
}

/** What came of an agent's lines. */
export function answerOf(
  did: readonly string[],
  wrong: readonly string[],
  news: readonly Kept[],
): string {
  const part = (head: string, lines: readonly string[]): string[] =>
    lines.length === 0 ? [] : [head, ...lines.map((line) => `  ${line}`)];
  return [
    ...(did.length === 0 ? ["Nothing was done."] : part("Done:", did)),
    ...part("Not done:", wrong),
    ...part("Since you looked last:", news.map(told)),
  ].join("\n");
}
