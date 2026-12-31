// The contract of inputsService: what each person has chosen on the page with every input
// (apps/web-experimental). One row for each, so every input there has a real value to change.

import { crud, defineContract, mutation } from "@fitzzero/quickdraw-core";
import { z } from "zod";
import { isoDateSchema } from "./helpers.js";

/** A day is no moment: it has no time and no time zone, so it's the same text for everybody. */
const day = z.iso.date("Write it as 2027-03-12");
/** Whoever fills this in reads these sentences. The page only passes them on. */
const fields = z.object({
  name: z
    .string()
    .min(1, "What are you called?")
    .max(50, "Fifty letters at most")
    // So that one can see the server refuse something
    .refine((name) => name !== "Nobody", "That can't be: somebody is there"),
  description: z.string().max(500, "Five hundred letters at most"),
  email: z.email("That's no e-mail address").nullable(),
  seats: z.int("Whole seats only").min(1, "One at least").max(9, "Nine at most"),
  isPacked: z.boolean(),
  size: z.enum(["s", "m", "l"]).nullable(),
  startDate: day.nullable(),
  endDate: day.nullable(),
  // Nothing on the page shows these yet. Each waits for its input in quickdraw-ui
  hasRead: z.boolean(),
  extras: z.array(z.enum(["breakfast", "parking", "late"])).max(3),
  day: day.nullable(),
  time: z.iso.time({ precision: -1, error: "Write it as 18:30" }).nullable(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/u, "Write it as #2155c4")
    .nullable(),
  city: z.string().max(100).nullable(),
  ratingValue: z.int().min(1).max(5).nullable(),
  scale: z.int().min(1).max(10).nullable(),
  loud: z.int().min(0).max(100),
});
const inputsSchema = fields.extend({
  id: z.string().describe("The person's own id: each of them has one row."),
  // The database holds any text there, so one more size needs no migration
  size: z.string().nullable(),
  extras: z.array(z.string()),
  createdAt: isoDateSchema,
  updatedAt: isoDateSchema,
});

export const inputsContract = defineContract("inputsService", {
  describe:
    "What a person has chosen on the page that shows every input: a name, a size, some days. Nothing else reads it.",
  entity: inputsSchema,
  methods: {
    open: mutation({
      input: z.object({}),
      output: "entity",
      describe: "Reads the caller's own row, and makes it the first time.",
    }),
    ...crud.contract({
      entity: inputsSchema,
      update: { input: fields.partial(), describe: "Changes what the caller has chosen." },
    }),
  },
});
