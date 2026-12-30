// The contract of documentService. Documents are the template's JSON
// access-list example: the read/write kit's methods, the sharing kit's (which
// edit the list), and the admin kit's, all decided by one policy on the
// service (`jsonAcl("acl", { owner: "ownerId" })`).

import { admin, crud, defineContract, sharing } from "@fitzzero/quickdraw-core";
import { z } from "zod";
import { aceSchema, isoDateSchema, takesContent } from "./helpers.js";

const ABOUT_TEXT = "Any text, Markdown for example. It's stored as it is.";
const textSchema = z.string().max(100000);

const newDocumentSchema = z.object({
  title: z.string().min(1).max(200),
  text: textSchema.optional().describe(ABOUT_TEXT),
});

/** What `update` may change: every field optional (the kit adds `id`). */
const documentPatchSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  text: textSchema.optional().describe(ABOUT_TEXT),
});

/**
 * A document row: the JSON access-list pattern. Its owner holds Admin, and
 * `acl` lists everyone else it is shared with (`[{ userId, level }]`);
 * whoever may read the document receives the list.
 */
const documentSchema = z.object({
  id: z.string(),
  title: z.string(),
  text: z.string().describe(ABOUT_TEXT),
  ownerId: z.string(),
  acl: z.array(aceSchema).nullable(),
  createdAt: isoDateSchema,
  updatedAt: isoDateSchema,
});

export const documentContract = defineContract("documentService", {
  describe:
    "Documents a user writes and shares with other users at a level: create, read, update and delete them, and change who they are shared with.",
  entity: documentSchema,
  methods: {
    // The read/write kit: `list` answers the documents the caller owns or
    // that are shared with them, a page at a time (cursor), sorted by a
    // declared field (`{ field: "updatedAt", direction: "desc" }` for the
    // most recent first)
    ...crud.contract({
      entity: documentSchema,
      get: { describe: "Reads one document." },
      list: { filter: ["ownerId"], sort: ["updatedAt", "title", "createdAt"] },
      // old names: only the two schemas stay with the release after this one
      create: {
        input: takesContent(newDocumentSchema),
        describe: "Creates a document owned by the caller.",
      },
      update: {
        input: takesContent(documentPatchSchema),
        describe: "Changes a document's title or text.",
      },
      delete: { describe: "Deletes a document." },
    }),
    // The sharing kit, on the access list the policy reads
    ...sharing.contract({ mode: "acl", methods: ["share", "unshare", "setLevel", "listShares"] }),
    // The admin screens: every document, for holders of a service-wide Admin
    // grant, who may change its title and text; its owner and who it is
    // shared with stay the owner's and the sharing kit's. No adminCreate: a
    // document needs an owner, which no admin edit writes
    ...admin.contract({
      entity: documentSchema,
      filter: ["ownerId"],
      sort: ["updatedAt", "title", "createdAt"],
      editable: ["title", "text"],
      expose: [
        "adminList",
        "adminGet",
        "adminUpdate",
        "adminDelete",
        "adminMeta",
        "adminSubscribers",
        "adminReemit",
      ],
    }),
  },
});
