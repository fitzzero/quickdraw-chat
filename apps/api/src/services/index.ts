/**
 * Every service the API serves, in one list: the server, the MCP server and
 * the tests take theirs from here, so a new service lands in every root at
 * once. Each service is an object, defined once when its module loads; what
 * a root configures (the push transport, the server a deleted user's sockets
 * end on) it sets up itself (`configurePush`, `configureUsers`).
 * ── quickdraw-game:start ──
 * The netcode bench takes its list from here too, and each root sets up the
 * game's seed and tunables (`createGameRuntime`).
 * ── quickdraw-game:end ──
 * ── quickdraw-experimental:start ──
 * Each root also makes the open boards of its server (`createBoards`).
 * ── quickdraw-experimental:end ──
 */

import { chatService } from "./chat/index.js";
import { documentService } from "./document/index.js";
import { messageService } from "./message/index.js";
import { pushService } from "./push-subscription/index.js";
import { userService } from "./user/index.js";
// ── quickdraw-game:start ──
import { definitionService } from "./definition/index.js";
import { gameService } from "./game/index.js";
// ── quickdraw-game:end ──
// ── quickdraw-experimental:start ──
import { boardService } from "./board/index.js";
import { inputsService } from "./inputs/index.js";
// ── quickdraw-experimental:end ──

export const services = [
  userService,
  chatService,
  messageService,
  documentService,
  pushService,
  // ── quickdraw-game:start ──
  gameService,
  definitionService,
  // ── quickdraw-game:end ──
  // ── quickdraw-experimental:start ──
  boardService,
  inputsService,
  // ── quickdraw-experimental:end ──
] as const;

/** The service names, as grants and the wire name them. */
export function serviceNames(): string[] {
  return services.map((service) => service.name);
}
