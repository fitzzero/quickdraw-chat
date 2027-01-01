// The contract of userService: the user entity and its field tiers, the
// caller's own row, the profile update and the admin kit (which edits grants
// too, `grants: true` here and in apps/api/src/services/user/index.ts).

import { admin, defineContract, mutation, nullable, query } from "@fitzzero/quickdraw-core";
import { z } from "zod";
import {
  accessLevelSchema,
  cuidSchema,
  httpsUrlSchema,
  isoDateSchema,
  publicProfileSchema,
} from "./helpers.js";
import { oneLine } from "../names.js";

const updateUserSchema = z.object({
  id: cuidSchema("user ID"),
  data: z.object({
    // on one line, since others read it in the middle of their own text. Whoever fills this in reads these sentences
    name: z
      .string()
      .overwrite(oneLine)
      .min(1, "Give yourself a name")
      .max(50, "Fifty letters at most")
      .optional(),
    // shown to other users: https only
    image: httpsUrlSchema.optional(),
  }),
});

/**
 * A user row. Any signed-in user may read a profile; `email` and
 * `serviceAccess` reach only readers with Admin on the row (`fields` below):
 * the user themself and holders of a service-wide Admin grant. Readers below
 * that receive the row without them, so the row types make them optional.
 */
const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  image: z.string().nullable(),
  serviceAccess: z
    .record(z.string(), accessLevelSchema)
    .nullable()
    .describe('Service-wide grants, by service name: { "chatService": "Admin" }.'),
  // ── quickdraw-game:start ──
  // see apps/api/src/auth/guest.ts
  isGuest: z.boolean().describe("An anonymous game guest."),
  // ── quickdraw-game:end ──
  createdAt: isoDateSchema,
  updatedAt: isoDateSchema,
});

export const userContract = defineContract("userService", {
  describe:
    "Users: anyone signed in may read a user's public profile; a user reads their own row and changes their name or image, as may a service-wide Moderate.",
  entity: userSchema,
  // only the user themself and a service-wide Admin grant receive these
  fields: { email: "Admin", serviceAccess: "Admin" },
  methods: {
    getMe: query({
      input: z.object({}),
      // The caller's own row, or null when there is none. Field tiers apply,
      // so the caller keeps `email` and `serviceAccess` only while the
      // service's policy gives a user Admin on their own row.
      output: nullable("entity"),
      describe: "Reads the caller's own user.",
    }),
    updateUser: mutation({
      input: updateUserSchema,
      // The changed public profile, which every signed-in user may read: a
      // hand-written output is not stripped by `fields`, so it names nothing
      // tiered (`email` would reach a userService Moderate who updates
      // someone else). The new row reaches its subscribers as usual.
      output: z.union([z.object({ error: z.literal("name_taken") }), publicProfileSchema]),
      describe:
        'Changes a user\'s name or https image; answers their public profile, or { error: "name_taken" } when another user has the name.',
    }),
    // The admin screens: every user, for holders of a service-wide Admin
    // grant. `adminSetGrants` (`grants: true`) changes the grants it names and
    // leaves the user's others; `adminUpdate` with `serviceAccess` replaces
    // them all. Either reaches the user's open sockets at once
    ...admin.contract({
      entity: userSchema,
      grants: true,
      sort: ["createdAt", "name", "email"],
      editable: [
        "email",
        "name",
        "image",
        // ── quickdraw-game:start ──
        "isGuest",
        // ── quickdraw-game:end ──
        "serviceAccess",
      ],
    }),
  },
});
