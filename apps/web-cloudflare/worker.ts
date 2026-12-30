// What a request meets first. All that the web app says about addresses, cookies and headers is in
// apps/web/next.config.mjs, and OpenNext's Worker reads it there. So here is only what Next.js can't know.
import next from "../web/.open-next/worker.js";

export default {
  /**
   * Cloudflare answers plain http as well, unless somebody has switched that off for the whole domain. Nobody could sign
   * in there: the API only lets in the page's address with https, and the session's cookie goes nowhere else.
   */
  fetch(request, env, ctx) {
    const address = new URL(request.url);
    if (address.protocol === "https:" || address.hostname === "localhost") {
      return next.fetch(request, env, ctx);
    }
    address.protocol = "https:";
    return Response.redirect(address.href, 308);
  },
} satisfies Worker;

/** As much of Cloudflare's own types as this file needs. */
interface Worker {
  fetch(request: Request, env: unknown, ctx: unknown): Response | Promise<Response>;
}
