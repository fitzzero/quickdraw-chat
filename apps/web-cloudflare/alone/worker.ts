// What a page's request meets first, when the quickdraw-ui app is on Cloudflare without the standard one. What an address
// answers is in the folder already (wrangler.jsonc). So here is only what no list can say.
export default {
  async fetch(request, { ASSETS }) {
    const address = new URL(request.url);
    // Nobody could sign in there: the API only lets in the page's address with https
    if (address.protocol !== "https:" && address.hostname !== "localhost") {
      address.protocol = "https:";
      return Response.redirect(address.href, 308);
    }
    const answer = await ASSETS.fetch(request);
    if (answer.status !== 404) return answer;
    // Each page has one address. Cloudflare takes a slash away only where a file has that name, and no id has one
    if (address.pathname.endsWith("/")) {
      address.pathname = address.pathname.slice(0, -1);
      return Response.redirect(address.href, 308);
    }
    // Only whoever opens a page gets "Not Found" as a page. "/404.html" would lead on to "/404"
    const isPage = request.headers.get("accept")?.includes("text/html") === true;
    const said = isPage ? await ASSETS.fetch(new URL("/404", address)) : answer;
    // `_headers` only knows the address, so it says "a year" for a script that isn't there, too
    const headers = new Headers(said.headers);
    headers.set("Cache-Control", "no-store");
    return new Response(said.body, { status: 404, headers });
  },
} satisfies Worker;

/** As much of Cloudflare's own types as this file needs. */
interface Worker {
  fetch(request: Request, env: { readonly ASSETS: Files }): Promise<Response>;
}
interface Files {
  fetch(asked: Request | URL): Promise<Response>;
}
