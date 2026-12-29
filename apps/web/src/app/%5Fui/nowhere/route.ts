import { readFile } from "node:fs/promises";
import { FILES } from "@project/web-experimental/ours";

const PAGE = `${FILES}/pages.html`;

/**
 * The page as a file of this server. It is made after this app's build, so a
 * host that packs up each route by itself (Vercel) doesn't have it in here, and
 * asks its own site for it.
 */
async function pageFor(request: Request): Promise<string> {
  try {
    return await readFile(`public${PAGE}`, "utf8");
  } catch {
    const answer = await fetch(new URL(PAGE, request.url));
    return answer.ok ? answer.text() : "Not Found";
  }
}

/**
 * An address that no page has, for everybody who hasn't chosen this app: the
 * other one's "Not Found". `next.config.mjs` sends them here and not to the file
 * itself, because Next.js answers 200 with each file that it sends.
 */
export async function GET(request: Request): Promise<Response> {
  return new Response(await pageFor(request), {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // Both apps have this address, as those in next.config.mjs
      "Cache-Control": "private, no-cache",
      Vary: "Cookie",
    },
  });
}
