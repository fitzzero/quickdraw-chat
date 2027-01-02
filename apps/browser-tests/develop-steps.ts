/**
 * `bun run dev` for a copy of the quickdraw-ui app. A test changes the copy's code as somebody does who
 * develops, and nobody ever finds that in the repository.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Page } from "playwright/test";
import { DOCUMENTS, FILES, PAGES, isLike, madeAt } from "../web-experimental/src/ours.js";
import { isOfWebServer } from "./pages-steps.js";

const ROOT = path.join(import.meta.dirname, "../..");
const OWN = "apps/web-experimental";
/** What the app takes from elsewhere in the repository. */
const AROUND = ["apps/web", "node_modules", "packages", "tsconfig.json", `${OWN}/node_modules`];
const isCode = (file: string): boolean => !/\/(?:node_modules|\.turbo|dist)$/u.test(file);

/** The dev server of the first web server that somebody could start now. */
async function freeAddress(): Promise<{ readonly web: string; readonly made: string }> {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const at = server.address();
  server.close();
  await once(server, "close");
  const port = typeof at === "object" && at !== null ? at.port : 0;
  const web = String(port - Number(new URL(madeAt("0")).port));
  return { web, made: madeAt(web) };
}

export class Copy {
  private readonly home = realpathSync(mkdtempSync(path.join(tmpdir(), "quickdraw-develop-")));
  private readonly was = new Map<string, string>();
  private server: ChildProcess | undefined;
  private made = "";

  /** Comes back once it runs. */
  public async start(): Promise<void> {
    mkdirSync(path.join(this.home, "apps"));
    cpSync(path.join(ROOT, OWN), path.join(this.home, OWN), { recursive: true, filter: isCode });
    for (const one of AROUND) symlinkSync(path.join(ROOT, one), path.join(this.home, one));
    const { web, made } = await freeAddress();
    // The browser has its cookies for this name
    this.made = made.replace("127.0.0.1", "localhost");
    // The other settings are those of the finished build (apps/web/package.json)
    const own = { PORT: web, BEGUN_BY: String(process.pid), QUICKDRAW_UI: "" };
    const env = {
      ...process.env,
      ...own,
      NEXT_PUBLIC_API_URL: "",
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "",
    };
    const ends = path.join(import.meta.dirname, "ends-with-its-run.ts");
    const server = spawn(process.execPath, ["--import", ends, "scripts/dev.ts"], {
      ...{ cwd: path.join(this.home, OWN), env, stdio: ["ignore", "pipe", "inherit"] },
    });
    this.server = server;
    // It says so
    await new Promise<void>((go, fail) => {
      server.stdout.once("data", () => {
        go();
      });
      server.once("exit", (code) => {
        fail(new Error(`scripts/dev.ts didn't start: ${String(code)}`));
      });
    });
  }

  /** The page gets this app from there, as the standard app's web server does it while one develops. */
  public async leadTo(page: Page): Promise<void> {
    await page.route(isOfWebServer, async (route) => {
      const { pathname, search } = new URL(route.request().url());
      const all = Object.entries({ ...PAGES, ...DOCUMENTS });
      const [, file] = all.find(([address]) => isLike(pathname, address)) ?? [];
      const own = file === undefined ? pathname : `${FILES}/${file}.html`;
      await route.continue(own.startsWith(FILES) ? { url: this.made + own + search } : {});
    });
  }

  /** Somebody saves this file of the app. */
  public save(file: string, from: string, to: string): void {
    const { at, text } = this.keep(file);
    if (!text.includes(from)) throw new Error(`${file} doesn't say ${from}`);
    writeFileSync(at, text.replace(from, to));
  }
  /** Most editors empty a file, and then they write it. On a busy computer, that's a moment later. */
  public saveSlowly(file: string, from: string, to: string): void {
    const { at, text } = this.keep(file);
    writeFileSync(at, "");
    // A tenth of a second in which nothing else has its turn here, or it could take much longer
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    writeFileSync(at, text.replace(from, to));
  }
  /** Somebody really empties it. */
  public empty(file: string): void {
    writeFileSync(this.keep(file).at, "");
  }
  /** Where it is, and what it says now. */
  private keep(file: string): { readonly at: string; readonly text: string } {
    const at = path.join(this.home, OWN, file);
    const text = readFileSync(at, "utf8");
    if (!this.was.has(at)) this.was.set(at, text);
    return { at, text };
  }
  /** And takes all of that back. */
  public takeBack(): void {
    for (const [at, text] of this.was) writeFileSync(at, text);
    this.was.clear();
  }

  public end(): void {
    this.server?.removeAllListeners();
    this.server?.kill();
    rmSync(this.home, { recursive: true, force: true });
  }
}
