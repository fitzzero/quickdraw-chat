/**
 * `bun run dev:alone` for a copy of the quickdraw-ui app: no other server is in front of it. A test changes the
 * copy's code as somebody does who develops, and nobody ever finds that in the repository.
 */

import { type ChildProcess, spawn } from "node:child_process";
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
import { tmpdir } from "node:os";
import path from "node:path";
import type { Page } from "playwright/test";

const ROOT = path.join(import.meta.dirname, "../..");
const OWN = "apps/web-experimental";
/** What the app takes from elsewhere in the repository. */
const AROUND = ["apps/web", "node_modules", "packages", "tsconfig.json", `${OWN}/node_modules`];
const isCode = (file: string): boolean => !/\/(?:node_modules|\.turbo|dist)$/u.test(file);

export class Copy {
  private readonly home = realpathSync(mkdtempSync(path.join(tmpdir(), "quickdraw-develop-")));
  private readonly was = new Map<string, string>();
  private server: ChildProcess | undefined;
  /** Its address. The browser has its cookies for this name, whatever the port. */
  public origin = "";

  /** Comes back once it runs. */
  public async start(): Promise<void> {
    mkdirSync(path.join(this.home, "apps"));
    cpSync(path.join(ROOT, OWN), path.join(this.home, OWN), { recursive: true, filter: isCode });
    for (const one of AROUND) symlinkSync(path.join(ROOT, one), path.join(this.home, one));
    // The other settings are those of the finished build (apps/web/package.json)
    const own = { PORT: "0", BEGUN_BY: String(process.pid), QUICKDRAW_UI: "" };
    const env = {
      ...process.env,
      ...own,
      NEXT_PUBLIC_API_URL: "",
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "",
    };
    const ends = path.join(import.meta.dirname, "ends-with-its-run.ts");
    const server = spawn(process.execPath, ["--import", ends, "scripts/dev.ts", "--alone"], {
      ...{ cwd: path.join(this.home, OWN), env, stdio: ["ignore", "pipe", "inherit"] },
    });
    this.server = server;
    // It says so, and where: any port that was free
    this.origin = await new Promise<string>((go, fail) => {
      server.stdout.once("data", (line: Buffer) => {
        const [found] = /http:\/\/localhost:\d+/u.exec(line.toString()) ?? [];
        if (found === undefined) fail(new Error(`scripts/dev.ts says no address: ${String(line)}`));
        else go(found);
      });
      server.once("exit", (code) => {
        fail(new Error(`scripts/dev.ts didn't start: ${String(code)}`));
      });
    });
  }

  /** Opens an address of the copy, in the look whose file these tests change. */
  public async goTo(page: Page, address: string): Promise<void> {
    // A browser keeps that for each address apart, so the one of the other tests isn't there
    await page.addInitScript(() => {
      localStorage.setItem("quickdraw-look", "quickdraw");
    });
    await page.goto(this.origin + address);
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
