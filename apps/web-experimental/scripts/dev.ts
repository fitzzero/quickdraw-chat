// `bun run dev` for the app that quickdraw-ui draws. It makes each file when a browser asks for it, and after a
// change only what is another one (bundles.ts, packages.ts). The standard app's web server passes all of that on
// (src/ours.ts). So there's one address for both apps, on this computer, in the same network and through a preview.
// With `--alone` (`bun run dev:alone`), there's no standard app in front of it. Then it listens at that address itself.
// And every open page hears of a change as soon as it's there, and goes on with it (src/dev/changes.ts).
import { type FSWatcher, readFileSync, readdirSync, statSync, watch } from "node:fs";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { type BuildFailure, build } from "esbuild";
import type { Made } from "../src/dev/changes.ts";
import { DEV, FILES, PAGES, madeAt } from "../src/ours.ts";
import { PROTECTS, besideAt, htmlAt } from "./alone.ts";
import { type Build, DocumentBundle, type Page } from "./bundles.ts";
import { nameFor } from "./named.ts";
import { foldersOf, packages } from "./packages.ts";
import { COPIED, EACH_DOCUMENT, sent, setting, whichUi } from "./parts.ts";

const isFailure = (error: unknown): error is BuildFailure =>
  error instanceof Error && "errors" in error && Array.isArray(error.errors);
/**
 * Why it doesn't work, in one line. `where` is the best guess, when the error doesn't say the file and the line.
 */
function lineFor(error: unknown, where: string): string {
  const [first] = isFailure(error) ? error.errors : [];
  const { file, line } = first?.location ?? {};
  const why = first?.text ?? (error instanceof Error ? error.message : String(error));
  const at = file === undefined ? where : `${file}:${String(line)}`;
  return `${at}: ${why.replaceAll(/\s+/gu, " ")}`;
}

/** So long the web server lets a page wait, in milliseconds, with some to spare. Then it asks again. */
const PATIENCE = 20_000;

/** A document as its code is right now. */
class Live {
  /** The last build that went well, the files of the one before, and why there's none after it. */
  public last: Build | undefined;
  private before: ReadonlyMap<string, string> = new Map();
  private mistake: string | undefined;
  /** How often somebody has saved something, and how much of that is in the build that has begun, and in the last one. */
  private saves = 1;
  private begun = 0;
  private done = 0;
  /** What somebody has saved since then. */
  private readonly saved = new Set<string>();
  private building = Promise.resolve();
  /** Pages that wait for a change. */
  private readonly waiting = new Set<() => void>();
  /** Somebody has had it open. */
  public isUsed = false;

  private readonly bundle: DocumentBundle;

  constructor(bundle: DocumentBundle) {
    this.bundle = bundle;
  }

  public get isOpen(): boolean {
    return this.waiting.size > 0;
  }
  /** Its code has changed. */
  public forget(file: string): void {
    if (this.done === this.saves && this.mistake === undefined) this.saved.clear();
    this.saved.add(file);
    this.saves += 1;
  }
  /** Comes back once all is as in the files. */
  public async now(): Promise<void> {
    if (this.begun !== this.saves) {
      this.begun = this.saves;
      this.building = this.building.then(() => this.make());
    }
    await this.building;
  }
  private async make(): Promise<void> {
    while ([...this.saved].some(isHalfWritten)) await aMoment();
    const { saves } = this;
    // What somebody saves meanwhile can be half in it. So no page gets that one, and the next is on its way
    const isLate = (): boolean => saves !== this.saves && this.last !== undefined;
    try {
      const made = await this.bundle.make();
      watchAll(made.inputs);
      // Then the page has to load, and with a mistake in there nothing of what was there would stay
      if (made.name !== this.last?.name) await made.tries();
      if (isLate()) return;
      this.before = this.last?.files ?? this.before;
      [this.last, this.mistake] = [made, undefined];
    } catch (error) {
      if (isLate()) return;
      // esbuild has said it already
      if (!isFailure(error)) console.error(error);
      this.mistake = lineFor(error, this.savedNow);
    }
    this.done = saves;
    for (const tell of this.waiting) tell();
  }

  /** What a page of it knows of its code. */
  public made(): Made {
    const { mistake, savedNow: saved, last: { name: root = "", late = {} } = {} } = this;
    const about = {
      document: this.bundle.name,
      root,
      late,
      ...(mistake !== undefined && { mistake }),
    };
    return { id: nameFor(JSON.stringify(about)), saved, ...about };
  }
  private get savedNow(): string {
    return [...this.saved].join(", ") || this.bundle.name;
  }
  /** Also of the build before, for a page that is just loading while the code changes. */
  public fileAt(address: string): string | undefined {
    return this.last?.files.get(address) ?? this.before.get(address);
  }

  /** Answers a page once something is new to it. */
  public tell(after: string | null, response: ServerResponse): void {
    // At once, or the web server would log an error when the page goes meanwhile
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.flushHeaders();
    const forget = (): void => {
      clearTimeout(timer);
      this.waiting.delete(tell);
    };
    const tell = (): void => {
      forget();
      response.end(JSON.stringify(this.made()));
    };
    const timer = setTimeout(tell, PATIENCE);
    response.on("close", forget);
    if (this.made().id === after) this.waiting.add(tell);
    else tell();
  }
}
const BUNDLES = EACH_DOCUMENT.map((name) => new DocumentBundle(name));
const LIVE = new Map<string, Live>(BUNDLES.map((bundle) => [bundle.name, new Live(bundle)]));

// ── The server ──────────────────────────────────────────────────────────

const hears = build({
  ...{ entryPoints: ["src/dev/changes.ts"], bundle: true, write: false, format: "iife" },
  ...{ target: "es2022", logLevel: "warning" },
});
/** Until the script has come, the browser still shows the page from before, when nothing stands in this one. */
const withoutWords = (html: string): string =>
  html.replace(/(?<=<div id="page">).*(?=<\/div>)/u, "");
/** Puts into the HTML how it hears of changes. */
async function hearing(html: string, made: Made): Promise<string> {
  const json = JSON.stringify(made).replaceAll("<", "\\u003c");
  const script = (await hears).outputFiles[0]?.text ?? "";
  const both = `<script id="made" type="application/json">${json}</script>\n    <script>${script}</script>`;
  return html.replace("<title>", () => `${both}\n    <title>`);
}
/** Where nothing has ever worked, so there's only the mistake to see. */
const NOTHING = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>One moment…</title>
  </head>
  <body></body>
</html>`;

/** The pages that all stand in one document, by the names of their files. */
const PAGE_AT = new Map<string, string>(
  Object.entries(PAGES).map(([address, file]) => [file, address]),
);
/** A document by its name, or one of its pages. */
function documentFor(name: string): { readonly live?: Live; readonly page?: Page } {
  const address = PAGE_AT.get(name);
  if (address === undefined) return { live: LIVE.get(name) };
  return { live: LIVE.get("pages"), page: { address } };
}
/** Somebody has it open, so from now on it's there after each change. */
async function opened(name: string): Promise<ReturnType<typeof documentFor>> {
  const found = documentFor(name);
  if (found.live) found.live.isUsed = true;
  await found.live?.now();
  return found;
}
/**
 * `isAgain`: the page loads for new code, and begins with what was there before. So it gets no first picture. That
 * takes the longest, and quickdraw-ui wouldn't put anything back in its place there: a browser says of a page that
 * a script loads that somebody has touched it, and whoever has done that stays where they are.
 */
async function htmlOf(name: string, isAgain: boolean): Promise<string | undefined> {
  const { live, page } = await opened(name);
  if (live?.last === undefined) return live && hearing(NOTHING, live.made());
  try {
    const html = isAgain ? withoutWords(await live.last.html()) : await live.last.html(page);
    return await hearing(html, live.made());
  } catch (error) {
    // Its first picture runs the page's own code. Nothing of that is there now, so whatever changes next, it loads
    // anew
    console.error(error);
    return hearing(NOTHING, { ...live.made(), root: "", mistake: lineFor(error, name) });
  }
}

const TYPES = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  map: "application/json",
  txt: "text/plain; charset=utf-8",
  woff2: "font/woff2",
  ico: "image/x-icon",
  png: "image/png",
  svg: "image/svg+xml",
  webmanifest: "application/manifest+json",
};
const typeOf = (file: string): string =>
  Object.entries(TYPES).find(([end]) => file.endsWith(`.${end}`))?.[1] ?? "text/plain";

/** Which file an address stands for: its name below `FILES`, or its address in the standard app's `public`. */
function nameAt(path: string, isOpened: boolean): string {
  // With Next.js in front, that one asks for the name itself (apps/web/next.config.mjs)
  if (path.startsWith(`${FILES}/`)) return path.slice(FILES.length + 1);
  const html = htmlAt(path);
  if (html !== undefined) return `${html}.html`;
  // For a file that isn't there, a page would be a script that doesn't run
  return isOpened && besideAt(path) === undefined ? "nowhere" : path;
}
function fileAt(
  file: string,
  isAgain: boolean,
): Promise<string | undefined> | string | Buffer | undefined {
  const copied = file.startsWith("/") ? besideAt(file) : COPIED.get(file);
  if (copied !== undefined) return readFileSync(copied);
  if (file.endsWith(".html")) return htmlOf(file.slice(0, -".html".length), isAgain);
  const [, name = ""] = /^chunks\/(\w+)-\w+\..+\.css$/u.exec(file) ?? [];
  const { live, page } = documentFor(name);
  if (page) return live?.last?.sheet(page, file);
  for (const one of LIVE.values()) {
    const found = one.fileAt(`${FILES}/${file}`);
    if (found !== undefined) return found;
  }
  return undefined;
}
/**
 * In a Conveyor pod, a page is also opened through a preview. Then it has its API beside it (src/app.ts), at a host that
 * only Conveyor knows.
 */
const elsewhere = setting("CONVEYOR_WORKSPACE_ID") === undefined ? [] : ["https:", "wss:"];
async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const { pathname, searchParams } = new URL(request.url ?? "", "http://localhost");
  const isOpened = request.headers.accept?.includes("text/html") === true;
  const file = nameAt(decodeURIComponent(pathname), isOpened);
  await begun;
  if (pathname === DEV.changes) {
    const { live } = await opened(searchParams.get("document") ?? "");
    if (live) live.tell(searchParams.get("after"), response);
    else response.writeHead(404).end();
    return;
  }
  // An address that no page has
  const isNowhere = file === "nowhere";
  const wanted = isNowhere ? "pages.html" : file;
  const found = await fileAt(wanted, request.headers.cookie?.includes(`${DEV.again}=1`) === true);
  // Nothing may be older than the code
  const headers = { "Content-Type": typeOf(wanted), "Cache-Control": "no-store" };
  response.writeHead(found === undefined || isNowhere ? 404 : 200, headers);
  const isPage = found !== undefined && wanted.endsWith(".html");
  response.end(isPage ? sent(String(found), ...elsewhere) : (found ?? "Not Found"));
}

// ── Changes ─────────────────────────────────────────────────────────────

/**
 * All folders of the app's own code, also when there's a mistake from the start, and nothing says yet what it
 * needs.
 */
const ownFolders = (): string[] => {
  const all = readdirSync("src", { recursive: true, withFileTypes: true });
  const inside = all
    .filter((one) => one.isDirectory())
    .map((one) => `${one.parentPath}/${one.name}`);
  // In "." is the HTML of the documents
  return [".", "src", ...inside];
};
/** The folders with all files that count, and which of them are the packages'. */
const watched = new Map<string, FSWatcher>();
const theirs = new Set<string>();
function watchAll(inputs: Build["inputs"] = { own: [], packages: [] }): void {
  for (const one of foldersOf(inputs.packages)) theirs.add(one);
  for (const one of new Set([...ownFolders(), ...foldersOf(inputs.own), ...theirs])) {
    const number = numberOf(one);
    if (watched.has(one) || number === undefined) continue;
    const watcher = watch(one, (_, file) => {
      if (numberOf(one) === number) hasChanged(one, file ?? "");
      else forget();
    });
    // The build of a package makes its folder anew, and it's gone for a moment. In another branch, it may never
    // come back
    const forget = (): void => {
      watcher.close();
      watched.delete(one);
      isBack(one);
    };
    watcher.on("error", forget);
    watched.set(one, watcher);
  }
}
/** The file system's number for a folder. Another one of the same name has another. */
const numberOf = (folder: string): number | undefined =>
  statSync(folder, { throwIfNoEntry: false })?.ino;
function isBack(folder: string): void {
  if (numberOf(folder) === undefined) setTimeout(isBack, 100, folder);
  else hasChanged(folder);
}
function hasChanged(folder: string, file = ""): void {
  if (theirs.has(folder)) packages.forget();
  soon(`${folder}/${file}`);
}
/** What somebody has open comes first, and nobody waits for the others. */
async function bring(file: string): Promise<void> {
  const start = performance.now();
  watchAll();
  const used = [...LIVE.values()].filter(({ isUsed }) => isUsed);
  for (const live of used.sort((one, other) => Number(other.isOpen) - Number(one.isOpen))) {
    const { isOpen } = live;
    await live.now();
    if (!isOpen) continue;
    const { mistake } = live.made();
    const took = `${String(Math.round(performance.now() - start))} ms`;
    if (mistake === undefined) console.log(`${file}: on the page after ${took}`);
  }
}
/**
 * Some editors write a file in several steps, and git writes many. So it waits until nothing has come for a moment.
 */
const MOMENT = 5;
let timer: NodeJS.Timeout | undefined;
function soon(file: string): void {
  for (const live of LIVE.values()) live.forget(file);
  clearTimeout(timer);
  timer = setTimeout(() => {
    bring(file).catch(console.error);
  }, MOMENT);
}

const aMoment = (): Promise<void> =>
  new Promise((go) => {
    setTimeout(go, MOMENT);
  });
/** So long nobody can have meant that a file is empty, in milliseconds. */
const EMPTY = 1_000;
/**
 * Most editors empty a file, and then they write it. On a busy computer, a while can pass in between. esbuild finds no
 * mistake in an empty file, and a page would miss what stands in there otherwise.
 */
function isHalfWritten(file: string): boolean {
  const found = statSync(file, { throwIfNoEntry: false });
  const isEmpty = found?.isFile() === true && found.size === 0;
  return isEmpty && Math.abs(Date.now() - found.mtimeMs) < EMPTY;
}

/** Every document once: that says which packages the app needs, and all of them are bundled together. */
async function begin(): Promise<void> {
  watchAll();
  await Promise.allSettled(BUNDLES.map((bundle) => bundle.rebuild()));
  await LIVE.get("pages")?.now();
}
const begun = begin();
/** No standard app is in front of it. So it's there for the whole network, and protects its pages itself. */
const isAlone = process.argv.includes("--alone");
const { hostname: host, port } = new URL(madeAt(process.env.PORT));
// Right away: somebody can come as soon as the web server is there, and then waits until all of this is
const server = createServer((request, response) => {
  if (isAlone) response.setHeaders(new Headers(PROTECTS));
  answer(request, response).catch((error: unknown) => {
    console.error(error);
    if (!response.headersSent) response.writeHead(500);
    response.end(String(error));
  });
}).listen(isAlone ? { port: Number(setting("PORT") ?? "3000") } : { port: Number(port), host });
await begun;
const at = server.address();
const own = `http://localhost:${String(typeof at === "object" ? at?.port : at)}`;
const both = setting("CLIENT_URL") ?? "http://localhost:3000";
const where = isAlone ? `: ${own}` : `, and one press from there the standard one: ${both}`;
console.log(`The quickdraw-ui app${where}  quickdraw-ui: ${whichUi().name}`);
