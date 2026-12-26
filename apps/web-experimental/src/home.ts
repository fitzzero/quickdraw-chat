// The home page's drawing: a card, and in it one small box for each chat.
import type { Shape } from "@fitzzero/quickdraw-ui/engine";

const CARD = { width: 320, height: 200, radius: 24, color: 0x2a2540ff };
const CHAT = { width: 12, height: 12, radius: 4, color: 0x9775faff };
const STEP = 18;
const IN_A_ROW = 15;
const ROWS = 3;

/** The boxes of a screen this wide and high, for somebody with this many chats. */
export function drawHome(width: number, height: number, chats: number): Shape[] {
  const left = Math.round((width - CARD.width) / 2);
  const top = Math.round((height - CARD.height) / 2);
  const boxes: Shape[] = [{ x: left, y: top, ...CARD }];
  for (let chat = 0; chat < Math.min(chats, IN_A_ROW * ROWS); chat++) {
    const x = left + 28 + (chat % IN_A_ROW) * STEP;
    const y = top + 136 + Math.floor(chat / IN_A_ROW) * STEP;
    boxes.push({ x, y, ...CHAT });
  }
  return boxes;
}
