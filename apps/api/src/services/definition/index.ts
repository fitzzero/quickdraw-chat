import { admin } from "@fitzzero/quickdraw-core/server";
import { definitionContract, type DefinitionDTO } from "@project/shared";
import { qd } from "../../quickdraw.js";
import { createServiceLogger } from "../../utils/logger.js";

const logger = createServiceLogger("definitionService");

/**
 * What a listener hears of an edited definition: its type, key and data, or
 * `data: null` for one the content no longer has (deleted, or disabled: the
 * reads and the API's start-up skip a disabled row), whose defaults apply
 * again.
 */
export type ChangedDefinition = Pick<DefinitionDTO, "type" | "key"> & {
  readonly data: DefinitionDTO["data"] | null;
};

type DefinitionChangedListener = (definition: ChangedDefinition) => void;

/** The most definitions listDefinitions answers. */
const MAX_LISTED_DEFINITIONS = 500;

/** Who hears about definition edits, as module state. */
const changedListeners = new Set<DefinitionChangedListener>();

/**
 * Subscribe to admin edits (e.g. the game sim hot-reloads tunables). Call
 * what it returns to hear no more of them; calling it again does nothing.
 */
export function onChanged(listener: DefinitionChangedListener): () => void {
  // An entry of its own, so the same listener subscribed twice ends one at a time
  const entry: DefinitionChangedListener = (definition) => {
    listener(definition);
  };
  changedListeners.add(entry);
  return () => {
    changedListeners.delete(entry);
  };
}

/**
 * Tells the listeners about an edited definition, after its write
 * committed: a listener that throws is logged and stops none of the others.
 */
export function notifyChanged(definition: ChangedDefinition): void {
  // A set: one that unsubscribes while it is told makes no other miss its turn
  for (const listener of changedListeners) {
    try {
      listener(definition);
    } catch (error) {
      logger.warn("A definition listener failed", {
        type: definition.type,
        key: definition.key,
        error,
      });
    }
  }
}

/**
 * DefinitionService — data-driven game content.
 *
 * The furnace lesson ("make everything resource-driven") applied to a
 * quickdraw backend: instead of content baked into the client, it lives
 * in Definition rows. Reads are Public (the game client fetches tunables
 * at load, pre- or post-auth); writes go through the generic admin UI, so
 * balance changes never require re-exporting the game — the server sim also
 * re-reads on change (see onChanged).
 */
export const definitionService = qd.defineService(definitionContract, {
  model: "definition",
  methods: {
    // quickdraw: hand-written because it lists only the enabled rows, to anyone signed in or not, in (type, key) order, where the read/write kit's list pages every row a policy grants
    listDefinitions: {
      access: "public",
      handler: ({ input, db }) =>
        db.definition.findMany({
          where: {
            enabled: true,
            ...(input.type !== undefined && input.type !== "" ? { type: input.type } : {}),
          },
          orderBy: [{ type: "asc" }, { key: "asc" }],
          // bounded: 5.0 refuses an unbounded read in development (unbounded-read)
          take: MAX_LISTED_DEFINITIONS,
        }),
    },
    // quickdraw: hand-written because a definition is addressed by (type, key), not by id, and a disabled one reads as null, where the read/write kit's get takes an id
    getDefinition: {
      access: "public",
      handler: async ({ input, db }) => {
        const row = await db.definition.findUnique({
          where: { type_key: { type: input.type, key: input.key } },
        });
        return row?.enabled === true ? row : null;
      },
    },
    // Definitions edited through the generic admin screens: every row,
    // enabled or not, for holders of a service-wide Admin grant. Each edit
    // reaches the listeners (the running sim's tunables) once the write
    // committed, in a unit of work of its own the reply does not wait for:
    // an edit that failed or rolled back never reaches the sim. A row
    // deleted, disabled or moved to another type or key reaches them as gone
    // from where it was (`data: null`).
    ...admin.handlers(definitionContract, {
      displayName: "Definitions",
      fieldOverrides: { data: { showInTable: false } },
      onCommitted: ({ before, after }) => {
        if (before !== undefined && (after?.type !== before.type || after.key !== before.key)) {
          notifyChanged({ type: before.type, key: before.key, data: null });
        }
        if (after !== null) {
          notifyChanged({
            type: after.type,
            key: after.key,
            data: after.enabled ? after.data : null,
          });
        }
      },
    }),
  },
});
