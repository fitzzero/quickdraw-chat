// How OpenNext turns the web app's build into a Worker (scripts/build.ts calls it).
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import prepared from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";
// ── quickdraw-experimental:start ──
import files from "@opennextjs/cloudflare/overrides/asset-resolver/index";
import { FILES } from "@project/web-experimental/ours";
// ── quickdraw-experimental:end ──

/**
 * The pages that Next.js has prepared lie beside the other files, and go out without its server. Nobody can write there,
 * so this is only right as long as no page renews itself. With the first `revalidate` or `revalidateTag`, the app needs
 * a bucket and a queue here and in wrangler.jsonc: https://opennext.js.org/cloudflare/caching
 */
const config = defineCloudflareConfig({
  incrementalCache: prepared,
  enableCacheInterception: true,
});
// ── quickdraw-experimental:start ──
/**
 * An address that no page has, for everybody who hasn't chosen the standard app. `next start` answers it with a route
 * (apps/web/src/app/%5Fui/nowhere), and here that would start Next's server for each of them. But it's a file, too.
 */
const ourNotFound: typeof files = {
  ...files,
  maybeGetAssetResult: async (event) => {
    if (event.rawPath !== `${FILES}/nowhere`) return files.maybeGetAssetResult?.(event);
    // As a whole, also for whoever has it already: a 404 is never "not modified"
    const { "if-none-match": _, ...headers } = event.headers;
    const page = await files.maybeGetAssetResult?.({
      ...{ ...event, headers },
      rawPath: `${FILES}/pages.html`,
    });
    if (page === undefined) return undefined;
    const said = { "cache-control": "private, no-cache", vary: "Cookie" };
    const type = page.headers["content-type"] ?? "text/html; charset=utf-8";
    return { ...page, statusCode: 404, headers: { ...said, "content-type": type } };
  },
};
config.middleware = { ...config.middleware, external: true, assetResolver: () => ourNotFound };
// ── quickdraw-experimental:end ──

export default config;
