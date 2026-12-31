import { isTaken } from "@fitzzero/quickdraw-core/prisma";
import { crud, owner } from "@fitzzero/quickdraw-core/server";
import { inputsContract } from "@project/shared";
import { qd } from "../../quickdraw.js";

/**
 * What each person has chosen on the page with every input: one row for each, with their own id. So whose it is, is all
 * that decides who may read and change it.
 */
export const inputsService = qd.defineService(inputsContract, {
  model: "inputs",
  access: owner("id"),
  methods: {
    open: {
      // the caller's own row: names no row by id
      access: "authenticated",
      handler: async ({ ctx, db }) => {
        const mine = { id: ctx.principal.userId };
        try {
          // With nothing to update, a row that is there is only read, and nobody hears of a change
          return await db.inputs.upsert({ where: mine, create: mine, update: {} });
        } catch (error) {
          if (!isTaken(error)) throw error;
          // Two windows came for the first time in the same moment, and the other one has made it
          return db.inputs.findUniqueOrThrow({ where: mine });
        }
      },
    },
    ...crud.handlers(inputsContract, { access: { update: { entry: "Moderate" } } }),
  },
});
