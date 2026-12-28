// What stands in the place of zod in a browser, against all that the installed zod has.

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "tsup";
import * as zod from "zod";
import { beforeAll, describe, expect, it } from "vitest";
import { z as standIn } from "./zod-browser.js";
import { zodBrowser } from "./zod-browser-plugin.js";

type Zod = typeof zod.z;
const NOT_HERE = /Contract schemas are not sent to the browser/u;
const isSchema = (one: unknown): one is zod.ZodType => one instanceof zod.ZodType;
const isObject = (one: unknown): one is object =>
  (typeof one === "object" || typeof one === "function") && one !== null;
const isStandIn = (one: unknown): boolean =>
  isObject(one) &&
  Reflect.get(Reflect.get(one, "~standard") ?? {}, "vendor") === "quickdraw-browser";

/** What a word of zod, or of a schema, gives when one calls it. */
function call(owner: object, word: string, given: readonly unknown[]): unknown {
  const value: unknown = Reflect.get(owner, word);
  if (typeof value !== "function") throw new TypeError(`"${word}" is nothing to call`);
  const made: unknown = Reflect.apply(value, owner, given);
  if (made instanceof Promise) made.catch(() => undefined);
  return made;
}
/** All that somebody can write after a schema and a dot. */
function wordsOf(schema: object): ReadonlySet<string> {
  const words = new Set<string>();
  for (let at = schema; at !== Object.prototype; at = Reflect.getPrototypeOf(at) ?? {}) {
    for (const word of Object.getOwnPropertyNames(at)) words.add(word);
  }
  return words;
}

const text = zod.string();
const kind = zod.object({ kind: zod.literal("a") });
const same = (value: unknown): unknown => value;
/** With one of these, each word that makes a schema makes one that works. */
const GIVEN: readonly (readonly unknown[])[] = [
  [{ id: text }],
  [text, text, { decode: same, encode: same }],
  [text, "a"],
  [kind],
  [[kind]],
  ["kind", [kind]],
  [["a", "b"]],
  ["a", () => true],
  [same],
  [same, text],
  [() => text],
  [Date],
  [],
];
const VALUES = ["a", { id: "a" }, ["a"], new Map([["a", "a"]]), new Set(["a"]), undefined];
async function madeBy(word: string): Promise<zod.ZodType | undefined> {
  for (const given of GIVEN) {
    try {
      const made = call(zod, word, given);
      if (!isSchema(made)) continue;
      for (const value of VALUES) await made.safeParseAsync(value);
      return made;
    } catch {
      // It takes something else
    }
  }
  return undefined;
}

describe("all that zod has", () => {
  /** The words that make a schema. */
  const makes = new Set<string>();
  /** The words of all these schemas: whether one asks them about a value, or they tell of a schema. */
  const words = new Map<string, "asks" | "tells" | undefined>();
  function learn(schema: zod.ZodType, word: string): void {
    const value: unknown = Reflect.get(schema, word);
    if (typeof value !== "function") {
      if (!isSchema(value)) words.set(word, "tells");
      return;
    }
    for (const given of [{}, same]) {
      try {
        if (!isSchema(call(schema, word, [given]))) words.set(word, "asks");
      } catch {
        // It takes something else
      }
    }
  }
  beforeAll(async () => {
    for (const word of Object.keys(zod)) {
      const schema = await madeBy(word);
      if (!schema) continue;
      makes.add(word);
      for (const own of wordsOf(schema)) {
        words.set(own, words.get(own));
        learn(schema, own);
      }
    }
    // They are there on purpose
    for (const own of ["~standard", "shape", "constructor"]) words.delete(own);
  });

  it("makes a stand-in where zod makes a schema", () => {
    expect(makes.size).toBeGreaterThan(90);
    for (const word of makes) expect(isStandIn(call(standIn, word, [{}])), word).toBe(true);
  });

  it("goes on being one, until somebody asks it something", () => {
    expect(words.size).toBeGreaterThan(130);
    const schema: unknown = call(standIn, "string", []);
    if (!isObject(schema)) throw new TypeError("there is no stand-in");
    for (const [word, does] of words) {
      if (does === "tells")
        expect(() => word in schema || call(schema, word, []), word).toThrow(NOT_HERE);
      else if (does === "asks") expect(() => call(schema, word, [{}]), word).toThrow(NOT_HERE);
      else expect(isStandIn(call(schema, word, [same])), word).toBe(true);
    }
  });

  it("is there under each of its names, and nobody can ask it anything there, either", () => {
    for (const word of Object.keys(zod)) {
      if (words.get(word) === "asks") {
        expect(() => call(standIn, word, [text, "a"]), word).toThrow(NOT_HERE);
      } else expect(isStandIn(Reflect.get(standIn, word)), word).toBe(true);
    }
  });
});

/** A contract sees no difference between the two. */
const isZod = (one: unknown): one is Zod => one === standIn;
/** What the admin kit reads of an entity. */
function fieldsOf(schema: zod.ZodType): string[] {
  const { properties } = schema["~standard"].jsonSchema.input({ target: "draft-07" });
  if (typeof properties !== "object" || properties === null) throw new TypeError("no object");
  return Object.keys(properties);
}
// oxlint-disable-next-line typescript/explicit-function-return-type -- zod knows it best
const chat = (z: Zod) => z.object({ id: z.string(), title: z.string().min(1), by: z.string() });
const OBJECTS: Readonly<Record<string, (z: Zod) => zod.ZodType>> = {
  "as it is": chat,
  "with more of them": (z) => chat(z).extend({ members: z.number().optional() }),
  "with more, safely": (z) => chat(z).safeExtend({ members: z.number() }),
  // oxlint-disable-next-line typescript/no-deprecated -- a contract can still have it
  "with those of another one": (z) => chat(z).merge(z.object({ members: z.number() })),
  "with some of them": (z) => chat(z).pick({ id: true, title: true }),
  "without some of them": (z) => chat(z).omit({ by: true }),
  "written out": (z) => z.object({ ...chat(z).shape, name: chat(z).shape.title.max(9) }),
  "in a list": (z) => z.array(chat(z)).element,
  "through a function": (z) => chat(z).apply((one) => one.omit({ by: true })),
  "with one that leads to itself": (z) => {
    const folder = chat(z).extend({
      get inside() {
        return z.array(folder);
      },
    });
    return folder;
  },
  "after all kinds of changes": (z) =>
    chat(z).strict().partial().describe("A chat").readonly().nullable().unwrap(),
};
describe("the fields of an object are the same", () => {
  it.each(Object.entries(OBJECTS))("%s", (_, make) => {
    if (!isZod(standIn)) throw new TypeError("there is only one");
    expect(fieldsOf(make(standIn))).toEqual(fieldsOf(make(zod.z)));
  });
});

it("can come out of a promise", async () => {
  const schema = call(standIn, "string", []);
  await expect(Promise.resolve(schema)).resolves.toBe(schema);
});

describe("a contract gets it, whichever way it asks for zod", () => {
  it.each([
    'import { z } from "zod";',
    'import * as z from "zod";',
    'import z from "zod";',
    'import * as z from "zod/v4";',
  ])("%s", async (line) => {
    const folder = await mkdtemp(path.join(tmpdir(), "zod-browser-"));
    try {
      const entry = path.join(folder, "contract.ts");
      await writeFile(entry, `${line}\nexport const made = z.object({ id: z.coerce.string() });`);
      await build({
        config: false,
        silent: true,
        entry: [entry],
        outDir: folder,
        format: "esm",
        outExtension: () => ({ js: ".mjs" }),
        noExternal: ["zod"],
        esbuildPlugins: [zodBrowser(import.meta.dirname)],
      });
      const contract: unknown = await import(pathToFileURL(path.join(folder, "contract.mjs")).href);
      expect(isStandIn(Reflect.get(Object.assign({}, contract), "made"))).toBe(true);
    } finally {
      await rm(folder, { recursive: true });
    }
  });
});
