// What a deploy may not do, in words. To whatever a token lacks, Cloudflare only says "Authentication error". And a
// deploy would hear that in the middle: the new version is already there when it asks for the site's address.
import { stripVTControlCharacters } from "node:util";
import { z } from "zod";

/** A token's rights, as Cloudflare's dashboard calls them (DEPLOYMENT.md has the whole list). */
const SCRIPTS = "Account → Workers Scripts → Edit";
const ROUTES = "Zone → Workers Routes → Edit";
const SETTINGS = "Account → Account Settings → Read";

/** The right for an address of Cloudflare's API. */
function rightFor(path: string): string {
  if (/^\/zones\b|\/routes\b/u.test(path)) return ROUTES;
  return path.includes("/workers/") ? SCRIPTS : SETTINGS;
}
const lacks = (right: string, where = ""): string =>
  `The token in CLOUDFLARE_API_TOKEN lacks "${right}"${where}.`;

const NOTHING = `Cloudflare refuses the token in CLOUDFLARE_API_TOKEN for everything. Has it expired, or is it cut off? Otherwise it lacks both "${SCRIPTS}" and "${ROUTES}".`;

/** What Cloudflare says to a token that may not do something, or that it doesn't know. */
const DENIED = [10_000, 10_001, 9109, 1000, 6003, 6111];

/** The right that wrangler has missed. It prints each address that Cloudflare has refused, with the reason below. */
export function lackingIn(output: string): string | undefined {
  const said = stripVTControlCharacters(output);
  const failed = /Cloudflare API \((\/[^)\s]+)\) failed\.\s+[^[]*\[code: (\d+)\]/gu;
  const denied = [...said.matchAll(failed)].find(([, , code]) => DENIED.includes(Number(code)));
  return denied?.[1] === undefined ? undefined : lacks(rightFor(denied[1]));
}

interface Answer<Result> {
  readonly result?: Result;
  /** Cloudflare's number for what went wrong, and its words. */
  readonly code?: number;
  readonly why: string;
}
const anyAnswer = z.object({
  success: z.boolean(),
  result: z.unknown(),
  errors: z.array(z.object({ code: z.number(), message: z.string() })).default([]),
});

/** Only ever reads. wrangler knows the first variable, too. */
async function ask<Result>(path: string, shape: z.ZodType<Result>): Promise<Answer<Result>> {
  const { CLOUDFLARE_API_BASE_URL: api = "https://api.cloudflare.com/client/v4" } = process.env;
  const headers = { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? ""}` };
  try {
    const response = await fetch(api + path, { headers, signal: AbortSignal.timeout(20_000) });
    const { success, result, errors } = anyAnswer.parse(await response.json());
    if (success) return { result: shape.parse(result), why: "" };
    const [{ code, message } = { code: response.status, message: response.statusText }] = errors;
    return { code, why: `${message} (${code})` };
  } catch (error) {
    return { why: String(error) };
  }
}
/** The account's name at workers.dev. Each version of a Worker has an address below it. */
export const nameOf = (account: string): Promise<Answer<{ readonly subdomain: string }>> =>
  ask(`/accounts/${account}/workers/subdomain`, z.object({ subdomain: z.string() }));

const isDenied = ({ code }: Answer<unknown>): boolean =>
  code !== undefined && DENIED.includes(code);

interface Found {
  /** What stops the deploy, with what to do about it. */
  readonly missing?: string;
  /** What nobody could find out right now. The deploy asks again. */
  readonly unknown?: string;
  readonly isDenied?: true;
}

async function lookAtWorkers(account: string): Promise<Found> {
  const name = await nameOf(account);
  if (isDenied(name)) return { missing: lacks(SCRIPTS), isDenied: true };
  if (name.code === 10_007) {
    // wrangler would ask for one, and nobody answers in a workflow
    return {
      missing:
        'This account has no name at workers.dev yet. Cloudflare gives it one when somebody opens "Workers & Pages" in the dashboard for the first time.',
    };
  }
  return name.result === undefined ? { unknown: `Workers Scripts: ${name.why}` } : {};
}

/** The address in a route such as `app.your-domain.com/*`. */
const addressIn = (pattern: string): string =>
  pattern.replace(/^https?:\/\//u, "").replace(/\/.*$/u, "");

async function lookAtZone(
  zone: string,
  domain: string,
  worker: string,
  host: string,
): Promise<Found> {
  const routes = await ask(
    `/zones/${zone}/workers/routes`,
    z.array(z.object({ pattern: z.string(), script: z.string().nullish() })),
  );
  if (isDenied(routes)) return { missing: lacks(ROUTES, ` for ${domain}`), isDenied: true };
  if (routes.result === undefined) return { unknown: `Workers Routes: ${routes.why}` };
  // Whoever takes this folder over into a second app can forget the name. The first one's visitors would get the second
  const elsewhere = routes.result
    .filter(({ pattern, script }) => script === worker && addressIn(pattern) !== host)
    .map(({ pattern }) => pattern);
  if (elsewhere.length > 0) {
    return {
      missing: `The Worker "${worker}" already answers at ${elsewhere.join(" and ")}, and this deploy would write over it. If that's another app, give this one a name of its own: "name" in apps/web-cloudflare/wrangler.jsonc. If it's the same app at a new address, take the old route away first, in Cloudflare's dashboard.`,
    };
  }
  const other = routes.result.find(({ pattern }) => pattern === `${host}/*`)?.script ?? worker;
  if (other === worker) return {};
  return {
    missing: `Another Worker, "${other}", has the route ${host}/*. Take it away there first, in Cloudflare's dashboard.`,
  };
}

async function lookAtRoute(account: string, worker: string, host: string): Promise<Found> {
  // As wrangler does: the domain is the host itself, or whatever stands behind one of its dots
  const domains = host.split(".").map((_part, at, parts) => parts.slice(at).join("."));
  for (const domain of domains.slice(0, -1)) {
    const query = new URLSearchParams({ name: domain, "account.id": account }).toString();
    const zones = await ask(`/zones?${query}`, z.array(z.object({ id: z.string() })));
    if (isDenied(zones)) return { missing: lacks(ROUTES, ` for ${host}`), isDenied: true };
    if (zones.result === undefined) return { unknown: `The domain of ${host}: ${zones.why}` };
    const [zone] = zones.result;
    if (zone !== undefined) return lookAtZone(zone.id, domain, worker, host);
  }
  return {
    missing: `The token sees no domain for ${host}. Either it lacks "${ROUTES}" there, or the domain isn't in this account.`,
  };
}

/** Looks whether `worker` can be deployed and gets all requests to `host`. */
export async function lookAtRights(
  account: string,
  worker: string,
  host: string,
): Promise<{ missing: string[]; unknown: string[] }> {
  const found = [await lookAtWorkers(account), await lookAtRoute(account, worker, host)];
  const unknown = found.flatMap((one) => one.unknown ?? []);
  if (found.every((one) => one.isDenied)) return { missing: [NOTHING], unknown };
  return { missing: found.flatMap((one) => one.missing ?? []), unknown };
}
