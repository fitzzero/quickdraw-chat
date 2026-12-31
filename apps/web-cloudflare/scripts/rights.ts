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
  /** What nobody could find out right now. wrangler asks again, or says itself what is wrong. */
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

/** The sites that the Worker's live version was deployed for. scripts/deploy.ts writes each one's into its message. */
async function sitesOf(account: string, worker: string): Promise<Answer<readonly string[]>> {
  const script = `/accounts/${encodeURIComponent(account)}/workers/scripts/${encodeURIComponent(worker)}`;
  const deployments = await ask(
    `${script}/deployments`,
    z.object({
      deployments: z.array(z.object({ versions: z.array(z.object({ version_id: z.string() })) })),
    }),
  );
  // There is no such Worker yet
  if (deployments.code === 10_007 || deployments.code === 10_090) return { result: [], why: "" };
  if (deployments.result === undefined) return { code: deployments.code, why: deployments.why };
  // The first one is live. It has two versions while somebody moves the visitors over bit by bit
  const [live] = deployments.result.deployments;
  const versions = await Promise.all(
    (live?.versions ?? []).map(({ version_id: id }) =>
      ask(
        `${script}/versions/${encodeURIComponent(id)}`,
        z.object({ annotations: z.object({ "workers/message": z.string().nullish() }).nullish() }),
      ),
    ),
  );
  const failed = versions.find(({ result }) => result === undefined);
  if (failed !== undefined) return { code: failed.code, why: failed.why };
  const messages = versions.map(({ result }) => result?.annotations?.["workers/message"] ?? "");
  // Whoever deploys by hand can write anything there
  const sites = messages.filter((message) => /^(?:[a-z\d-]+\.)+[a-z][a-z\d-]*$/u.test(message));
  return { result: sites, why: "" };
}

/** The address in a route such as `app.your-domain.com/*`. */
const addressIn = (pattern: string): string =>
  pattern.replace(/^https?:\/\//u, "").replace(/\/.*$/u, "");

interface Routes extends Found {
  /** All routes of the domain that `host` belongs to. */
  readonly routes?: readonly { readonly pattern: string; readonly script?: string | null }[];
}
async function routesAt(account: string, host: string): Promise<Routes> {
  // As wrangler does: the domain is the host itself, or whatever stands behind one of its dots
  const domains = host.split(".").map((_part, at, parts) => parts.slice(at).join("."));
  for (const domain of domains.slice(0, -1)) {
    const query = new URLSearchParams({ name: domain, "account.id": account }).toString();
    const zones = await ask(`/zones?${query}`, z.array(z.object({ id: z.string() })));
    if (isDenied(zones)) return { missing: lacks(ROUTES, ` for ${host}`), isDenied: true };
    if (zones.result === undefined) return { unknown: `The domain of ${host}: ${zones.why}` };
    const [zone] = zones.result;
    if (zone === undefined) continue;
    const routes = await ask(
      `/zones/${encodeURIComponent(zone.id)}/workers/routes`,
      z.array(z.object({ pattern: z.string(), script: z.string().nullish() })),
    );
    if (isDenied(routes)) return { missing: lacks(ROUTES, ` for ${domain}`), isDenied: true };
    if (routes.result === undefined) return { unknown: `Workers Routes: ${routes.why}` };
    return { routes: routes.result };
  }
  return {
    missing: `The token sees no domain for ${host}. Either it lacks "${ROUTES}" there, or the domain isn't in this account.`,
  };
}

const OWN_NAME = `If that's another app, give this one a name of its own: "name" in apps/web-cloudflare/wrangler.jsonc.`;

/** Whoever takes this folder over into a second app can forget the name. The first one's visitors would get the second. */
async function lookAtSites(
  account: string,
  worker: string,
  host: string,
  sites: readonly string[],
): Promise<Found> {
  const other = sites.find((site) => site !== host);
  if (other === undefined) return {};
  // An app that has moved has no route left at its old address
  const { routes } = await routesAt(account, other);
  const left = routes?.filter(({ script }) => script === worker).map(({ pattern }) => pattern);
  const old = left?.filter((pattern) => addressIn(pattern) !== host);
  if (old?.length === 0) return {};
  const move =
    old === undefined
      ? `take its route at ${other} away first, in Cloudflare's dashboard, and let the token see that it's gone: until this deploy is through, it needs "${ROUTES}" for that domain, too.`
      : `take ${old.join(" and ")} away first, in Cloudflare's dashboard.`;
  return {
    missing: `The Worker "${worker}" is the app at ${other}, and this deploy for ${host} would write over it. ${OWN_NAME} If it's the same app at a new address, ${move}`,
  };
}

function lookAtRoutes(
  { routes, ...found }: Routes,
  worker: string,
  host: string,
  isKnown: boolean,
): Found {
  if (routes === undefined) return found;
  // A version from before the deploy wrote the site into it. Only the routes can tell whose it is
  const elsewhere = routes
    .filter(({ pattern, script }) => script === worker && addressIn(pattern) !== host)
    .map(({ pattern }) => pattern);
  if (!isKnown && elsewhere.length > 0) {
    return {
      missing: `The Worker "${worker}" already answers at ${elsewhere.join(" and ")}, and this deploy would write over it. ${OWN_NAME} If it's the same app, take the old route away first, in Cloudflare's dashboard. After this deploy, you can add further addresses there again.`,
    };
  }
  const other = routes.find(({ pattern }) => pattern === `${host}/*`)?.script ?? worker;
  if (other === worker) return {};
  return {
    missing: `Another Worker, "${other}", has the route ${host}/*. Take it away there first, in Cloudflare's dashboard.`,
  };
}

/** Looks whether `worker` can be deployed and gets all requests to `host`. */
export async function lookAtRights(
  account: string,
  worker: string,
  host: string,
): Promise<{
  missing: string[];
  unknown: string[];
  /** What the deploy has to name: `host`'s own route, and all that the Worker already has at this domain. */
  routes: string[];
}> {
  const workers = await lookAtWorkers(account);
  const sites: Answer<readonly string[]> =
    workers.missing === undefined ? await sitesOf(account, worker) : { result: [], why: "" };
  const known = sites.result ?? [];
  const taken = await lookAtSites(account, worker, host, known);
  const at = await routesAt(account, host);
  // One reason is enough: with `taken`, the routes would say the same again
  const isKnown = known.includes(host) || taken.missing !== undefined;
  const found: Found[] = [workers, taken, lookAtRoutes(at, worker, host, isKnown)];
  if (isDenied(sites)) found.push({ missing: lacks(SCRIPTS) });
  else if (sites.result === undefined) found.push({ unknown: `The live version: ${sites.why}` });

  const own = (at.routes ?? []).filter(({ script }) => script === worker);
  const routes = [...new Set([`${host}/*`, ...own.map(({ pattern }) => pattern)])];
  const unknown = found.flatMap((one) => one.unknown ?? []);
  if (workers.isDenied && at.isDenied) return { missing: [NOTHING], unknown, routes };
  return { missing: found.flatMap((one) => one.missing ?? []), unknown, routes };
}
