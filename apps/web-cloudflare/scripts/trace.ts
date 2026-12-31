// Whether a site's address leads through Cloudflare. Cloudflare itself answers /cdn-cgi/trace there:
//
//   curl -fs https://your-domain.com/cdn-cgi/trace | node apps/web-cloudflare/scripts/trace.ts https://your-domain.com
//
// It needs no installed package: the workflow's last job has none.
import { text } from "node:stream/consumers";

/** That there is an answer isn't enough: many a host sends its first page for every address that it doesn't know. */
export function isCloudflareTrace(body: string, site: string): boolean {
  const lines = body.split(/\r?\n/u);
  return (
    lines.includes(`h=${new URL(site).hostname}`) && lines.some((line) => /^colo=\w+$/u.test(line))
  );
}

if (import.meta.main) {
  const [site = ""] = process.argv.slice(2);
  process.exitCode = isCloudflareTrace(await text(process.stdin), site) ? 0 : 1;
}
