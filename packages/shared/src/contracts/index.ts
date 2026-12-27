// The app's contracts. The web client is built from `contracts`
// (`createQuickdrawClient(contracts)`), keyed by service name, so a member
// reads as the server names it: `qd.chatService.createChat`.

import { chatContract } from "./chat.js";
import { documentContract } from "./document.js";
import { messageContract } from "./message.js";
import { pushContract } from "./push.js";
import { userContract } from "./user.js";
// ── quickdraw-game:start ──
import { definitionContract } from "./definition.js";
import { gameContract, worldSnapshotSchema } from "./game.js";
// ── quickdraw-game:end ──
// ── quickdraw-experimental:start ──
import { boardContract } from "./board.js";
// ── quickdraw-experimental:end ──

export { chatContract, documentContract, messageContract, pushContract, userContract };
// The push subscription's payload, which the service worker's REST renewal
// route (apps/api) checks as subscribePush does, and the four access levels,
// which the web's grants editor checks stored grants against
export { accessLevelSchema, pushSubscriptionSchema } from "./helpers.js";
// ── quickdraw-game:start ──
// The schema of what a world stream item decodes to (SnapshotDecoder)
export { definitionContract, gameContract, worldSnapshotSchema };
// ── quickdraw-game:end ──
// ── quickdraw-experimental:start ──
export { boardContract };
// What a stored board is read with, the app room of the pages at one, and an agent's name there
export { AGENT, boardOfRoom, boardRoom, boardStartSchema, KNOCK_LASTS } from "./board.js";
// What people and agents say to each other there
export type { Pin, Talk, Thread, Word } from "./board.js";
// ── quickdraw-experimental:end ──

export const contracts = {
  chatService: chatContract,
  documentService: documentContract,
  messageService: messageContract,
  pushService: pushContract,
  userService: userContract,
  // ── quickdraw-game:start ──
  definitionService: definitionContract,
  gameService: gameContract,
  // ── quickdraw-game:end ──
  // ── quickdraw-experimental:start ──
  boardService: boardContract,
  // ── quickdraw-experimental:end ──
};
