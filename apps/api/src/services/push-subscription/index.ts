import type { PushNotificationPayload } from "@project/shared";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { admin, owner } from "@fitzzero/quickdraw-core/server";
import { isPushServiceUrl, pushContract } from "@project/shared";
import webpush from "web-push";
import type { db as appDb } from "../../db.js";
import { createServiceLogger, errorMeta } from "../../utils/logger.js";
import { qd } from "../../quickdraw.js";

type Db = typeof appDb;

const logger = createServiceLogger("pushService");

/** How long push services may queue an undelivered notification. */
const PUSH_TTL_SECONDS = 86400;

/** How long one send may take in total, from the connection to the answer. */
const PUSH_TIMEOUT_MS = 10_000;

/** Body text cap — push payloads are size-limited (~4kb) and previews short. */
const PUSH_BODY_MAX_CHARS = 140;

/** The most devices of one user a push goes to. */
const MAX_SUBSCRIPTIONS_PER_USER = 50;

/** The most members of a chat a new-message push considers. */
const MAX_PUSHED_MEMBERS = 500;

/**
 * Delivers one payload to one endpoint. Injectable so tests capture sends
 * without touching real push services; production defaults to web-push.
 * Throw errors with `statusCode` 410/404 to signal an expired endpoint.
 */
export type PushTransport = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
) => Promise<void>;

export interface PushServiceOptions {
  /** Delivery override for tests; omit to use web-push (VAPID env keys). */
  transport?: PushTransport;
  /** When set, chat pushes skip users with a live socket. Default: quickdraw's presence. */
  isUserOnline?: (userId: string) => Promise<boolean>;
}

/** A push service's refusal, with the status that says whether the endpoint is gone. */
class PushRefusedError extends Error {
  constructor(readonly statusCode: number) {
    super(`The push service answered ${statusCode}`);
    this.name = "PushRefusedError";
  }
}

/**
 * Build the default web-push transport. Web push is a soft feature: without
 * VAPID keys the API boots normally and every send is a no-op, so forks that
 * don't want push never have to think about it.
 *
 * web-push signs and encrypts, and `fetch` sends: its signal ends the whole
 * request at `timeoutMs`, where web-push's own `timeout` counts only silence.
 */
export function createWebPushTransport(timeoutMs = PUSH_TIMEOUT_MS): PushTransport | undefined {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (
    publicKey === undefined ||
    publicKey === "" ||
    privateKey === undefined ||
    privateKey === ""
  ) {
    logger.info("VAPID keys not set — web push disabled (see env.example)");
    return undefined;
  }
  if (subject === undefined || subject === "") {
    // The subject is sent to push services as an operator contact — require
    // an explicit value rather than shipping a default nobody owns.
    logger.warn("VAPID_SUBJECT not set — web push disabled (set e.g. mailto:you@example.com)");
    return undefined;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return async (subscription, payload) => {
    const { endpoint, method, headers, body } = webpush.generateRequestDetails(
      subscription,
      payload,
      { TTL: PUSH_TTL_SECONDS },
    );
    const response = await fetch(endpoint, {
      method,
      headers: Object.entries(headers).map(([name, value]) => [name, String(value)]),
      body: new Uint8Array(body),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    // The status is the whole answer: let go of the connection
    await response.body?.cancel();
    if (!response.ok) throw new PushRefusedError(response.status);
  };
}

/**
 * How pushes go out, as module state set once by the server's start-up
 * (`configurePush`): a service object has no constructor, so the transport
 * lives here.
 */
const delivery: {
  transport: PushTransport | undefined;
  isUserOnline: (userId: string) => Promise<boolean>;
} = {
  transport: undefined,
  isUserOnline: (userId) => qd.presence.isOnline(userId),
};

/**
 * Sets the push transport (default: web-push from the VAPID env keys, or no
 * sends without them) and the online check (default: quickdraw's presence).
 * The server calls it at start-up; tests pass a capturing transport.
 */
export function configurePush(options: PushServiceOptions = {}): void {
  delivery.transport = options.transport ?? createWebPushTransport();
  delivery.isUserOnline = options.isUserOnline ?? ((userId) => qd.presence.isOnline(userId));
}

/** The host of an endpoint, for the log: the rest of the URL is a secret of its browser. */
function hostOf(endpoint: string): string {
  return URL.canParse(endpoint) ? new URL(endpoint).host : "(not a URL)";
}

/**
 * Send a payload to every subscription of some users, read in one query.
 * Endpoints the push service reports gone (410/404) are deleted, and so are
 * those of no known push service, without a send. Returns the delivered count.
 */
async function sendToUsers(
  db: Db,
  userIds: readonly string[],
  payload: PushNotificationPayload,
): Promise<number> {
  const { transport } = delivery;
  if (!transport || userIds.length === 0) return 0;

  const subscriptions = await db.pushSubscription.findMany({
    where: { userId: { in: [...userIds] } },
    take: MAX_SUBSCRIPTIONS_PER_USER * userIds.length,
  });
  if (subscriptions.length === 0) return 0;

  const body = JSON.stringify(payload);
  const gone: string[] = [];
  const results = await Promise.allSettled(
    subscriptions.map(async (sub) => {
      if (!isPushServiceUrl(sub.endpoint)) {
        // Stored before its host was checked, or the host left the list
        gone.push(sub.id);
        logger.warn("Removing a push subscription of no known push service", {
          userId: sub.userId,
          host: hostOf(sub.endpoint),
        });
        throw new Error("Not a push service");
      }
      try {
        await transport(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
        );
      } catch (error) {
        const statusCode =
          typeof error === "object" && error !== null && "statusCode" in error
            ? error.statusCode
            : undefined;
        if (statusCode === 410 || statusCode === 404) {
          // Expired/revoked endpoint — prune so we stop paying for it
          gone.push(sub.id);
          logger.info("Removing stale push subscription", { userId: sub.userId, statusCode });
        } else {
          logger.debug("Push send failed", { userId: sub.userId, statusCode, ...errorMeta(error) });
        }
        throw error;
      }
    }),
  );
  if (gone.length > 0) {
    await db.pushSubscription.deleteMany({ where: { id: { in: gone } } });
  }
  return results.filter((r) => r.status === "fulfilled").length;
}

async function deliverMessagePush(
  db: Db,
  message: { chatId: string; userId: string; content: string },
): Promise<void> {
  // Read-only lookups on other services' models (mutations stay with them)
  const [chat, sender, members] = await Promise.all([
    db.chat.findUnique({ where: { id: message.chatId }, select: { title: true } }),
    db.user.findUnique({ where: { id: message.userId }, select: { name: true } }),
    db.chatMember.findMany({
      where: { chatId: message.chatId, userId: { not: message.userId } },
      select: { userId: true },
      take: MAX_PUSHED_MEMBERS,
    }),
  ]);
  if (!chat) return;

  const preview = `${sender?.name ?? "Someone"}: ${message.content}`;
  const payload: PushNotificationPayload = {
    title: chat.title,
    body:
      preview.length > PUSH_BODY_MAX_CHARS
        ? `${preview.slice(0, PUSH_BODY_MAX_CHARS - 1)}…`
        : preview,
    url: `/chats/${message.chatId}`,
    // One notification per chat: a newer message replaces the last one
    tag: `chat-${message.chatId}`,
  };

  const online = await Promise.all(members.map((member) => delivery.isUserOnline(member.userId)));
  const offline = members.filter((_member, index) => !online[index]);
  await sendToUsers(
    db,
    offline.map((member) => member.userId),
    payload,
  );
}

/**
 * Push a new chat message to members who are not the sender and have no
 * live socket. Fire-and-forget from messageService.postMessage, after its
 * write: it never throws into (or slows down) the post. It runs in a unit of
 * work of its own (`detached`), so pruning an endpoint the push service
 * reports dead flushes when the push is done, long after the post's reply.
 */
export function notifyNewMessage(
  db: Db,
  message: { chatId: string; userId: string; content: string },
): void {
  if (!delivery.transport) return;
  void qd
    .run(() => deliverMessagePush(db, message), { detached: true })
    .catch((error: unknown) => {
      logger.error("Chat message push failed", { chatId: message.chatId, ...errorMeta(error) });
    });
}

/**
 * PushService — Web Push subscriptions for the PWA.
 *
 * Browsers register their push endpoint here (subscribePush) after the user
 * grants notification permission; a send fans a payload out to every
 * endpoint of a user and prunes the ones the push service reports dead
 * (410/404). New chat messages notify offline members via notifyNewMessage.
 * Each subscription belongs to its user (`owner`); only the admin screens
 * read other users' rows.
 */
export const pushService = qd.defineService(pushContract, {
  model: "pushSubscription",
  access: owner("userId"),
  // users only: a push endpoint belongs to a person's browser, so an agent
  // acting for a user (the MCP server) is refused, whatever its grants, on
  // the admin screens' methods too (the rows hold endpoints and push keys)
  kinds: ["user"],
  methods: {
    subscribePush: {
      // the caller's own endpoint: names no row by id
      access: "authenticated",
      handler: async ({ input, ctx, db }) => {
        const { userId } = ctx.principal;
        if (!isPushServiceUrl(input.endpoint)) {
          // Checked here and not in the schema, so that the log names the host:
          // a browser whose push service is missing from the list shows up there
          logger.warn("Push subscription refused: not a known push service", {
            userId,
            host: hostOf(input.endpoint),
          });
          throw new QuickdrawError("VALIDATION", "The endpoint is not a browser's push service");
        }
        // The endpoint is the identity: a browser re-subscribing reuses its row,
        // and one that switched accounts moves it to the caller
        await db.pushSubscription.upsert({
          where: { endpoint: input.endpoint },
          create: {
            userId,
            endpoint: input.endpoint,
            p256dh: input.keys.p256dh,
            auth: input.keys.auth,
          },
          update: { userId, p256dh: input.keys.p256dh, auth: input.keys.auth },
          select: { id: true },
        });
        logger.info("Push subscription registered", { userId });
        return { success: true as const };
      },
    },
    unsubscribePush: {
      // removes only the caller's own endpoint: names no row by id
      access: "authenticated",
      handler: async ({ input, ctx, db }) => {
        await db.pushSubscription.deleteMany({
          where: { endpoint: input.endpoint, userId: ctx.principal.userId },
        });
        return { success: true as const };
      },
    },
    sendTestPush: {
      // sends to the caller's own devices: names no row by id
      access: "authenticated",
      handler: async ({ ctx, db }) => {
        const sent = await sendToUsers(db, [ctx.principal.userId], {
          title: "Test notification",
          body: "Push notifications are working on this device.",
          url: "/account",
          tag: "test-push",
        });
        return { sent };
      },
    },
    ...admin.handlers(pushContract, { displayName: "Push Subscriptions" }),
  },
});
