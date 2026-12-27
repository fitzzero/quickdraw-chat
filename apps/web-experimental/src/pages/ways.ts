// The ways to sign in that the server has right now. Only the server knows them, so it's asked. It
// knows no page, as all live data here.
import { type AuthProviderInfo, authProviders } from "@fitzzero/quickdraw-core/client/core";

export interface Ways {
  /** Each of them knows who somebody is, such as Google. */
  readonly others: readonly AuthProviderInfo[];
  /** One can take the place of a demo person. Only a server for development offers that. */
  readonly hasDemo: boolean;
}

/** So long the server may take, because it can have to wake up first, and so long until it's asked again. */
const [PATIENCE, PAUSE] = [8_000, 1_000];
const after = (time: number): Promise<undefined> =>
  new Promise((go) => {
    setTimeout(go, time, undefined);
  });

/** Nothing, when the server doesn't answer, not even when it's asked once more. */
export async function askWays(apiUrl: string, more = 1): Promise<Ways | undefined> {
  const asked = authProviders({ apiUrl }).catch(() => undefined);
  const all = await Promise.race([asked, after(PATIENCE)]);
  if (all !== undefined) {
    return {
      others: all.filter(({ kind }) => kind === "oauth"),
      hasDemo: all.some(({ kind }) => kind === "mock"),
    };
  }
  if (more === 0) return undefined;
  await after(PAUSE);
  return askWays(apiUrl, more - 1);
}
