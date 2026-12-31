// Schema helpers shared by the contracts' schemas.

import { z } from "zod";
import { ACCESS_LEVELS } from "../types/access.js";

/** A cuid id field with a labeled error ("Invalid chat ID"). */
export function cuidSchema(label: string): z.ZodString {
  // oxlint-disable-next-line typescript/no-deprecated -- the ids are Prisma's `@default(cuid())`, CUID v1: `cuid2()` checks another pattern (any lowercase alphanumerics), so the ids the contracts admit and their JSON Schema would change
  return z.string().cuid(`Invalid ${label}`);
}

/** Payload of every by-id method: `{ id }`. */
export const byIdSchema = z.object({
  id: cuidSchema("ID"),
});

/**
 * The hosts of the browsers' push services: the only ones a push goes to. A
 * name that starts with `*.` stands for every host below it. A browser whose
 * host is missing here gets no notifications (the API logs the host it
 * refused), so add it to this list.
 */
export const PUSH_SERVICE_HOSTS: readonly string[] = [
  // Chrome, and the other browsers that use Google's push service
  "fcm.googleapis.com",
  // Chrome's Beta, Dev and Canary channels, and Chromium
  "jmt17.google.com",
  // Firefox
  "updates.push.services.mozilla.com",
  // Safari, and web apps on an iPhone's or iPad's home screen
  "*.push.apple.com",
  // Edge on Windows
  "*.notify.windows.com",
];

/** Whether a URL is an https address, on the usual port, of one of `PUSH_SERVICE_HOSTS`. */
export function isPushServiceUrl(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, port, hostname } = new URL(endpoint);
  if (protocol !== "https:" || port !== "") return false;
  return PUSH_SERVICE_HOSTS.some((host) =>
    host.startsWith("*.") ? hostname.endsWith(host.slice(1)) : hostname === host,
  );
}

/**
 * A Web Push endpoint URL. `subscribePush` also asks `isPushServiceUrl`, in
 * its handler, which logs the host it refuses.
 */
export const endpointSchema = z.url().max(2048);

/**
 * An https URL: an image other users' browsers load (an avatar), so never
 * http (a tracking pixel on public pages), `data:` or `javascript:`.
 */
export const httpsUrlSchema = z.url({ protocol: /^https$/, error: "Must be an https URL" });

/**
 * A browser push subscription: the endpoint plus its encryption keys.
 * Shared by the socket method (`subscribePush`) and the service-worker REST
 * renewal route, which carry the same payload.
 */
export const pushSubscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(512),
  }),
});

/**
 * old names: goes with the release after this one. A page or an agent from before the deploy still says
 * `content`, and zod drops a key that it doesn't know. A document would be stored without its words, and
 * nobody would hear of it.
 */
export const takesContent = <Schema extends z.ZodType>(
  schema: Schema,
): z.ZodPreprocess<Schema, z.input<Schema>> =>
  z.preprocess<unknown, Schema, z.input<Schema>>(
    (input: unknown) =>
      typeof input === "object" && input !== null && "content" in input
        ? { text: input.content, ...input }
        : input,
    schema,
  );

// ============================================================================
// Wire shapes the contracts share
// ============================================================================

/**
 * A date as subscribers and callers receive it: quickdraw sends `Date`
 * columns as ISO 8601 strings. Its JSON Schema (`format: "date-time"`) makes
 * the admin kit render the field as a date.
 */
export const isoDateSchema = z.iso.datetime();

export const accessLevelSchema = z.enum(ACCESS_LEVELS);

/** One entry of a JSON access list (`Document.acl`): `{ userId, level }`. */
export const aceSchema = z.object({
  userId: z.string(),
  level: accessLevelSchema,
});

/** A user's public profile, as other users see it: chat members, message authors. */
export const publicProfileSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  image: z.string().nullable(),
});

/** What most writes answer: the id of the row they wrote. */
export const idResultSchema = z.object({ id: z.string() });

/** What a delete answers: the id of the row it removed. */
export const deletedResultSchema = z.object({
  id: z.string(),
  deleted: z.literal(true),
});
