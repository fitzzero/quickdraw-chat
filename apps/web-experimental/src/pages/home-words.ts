// What the home page says. All of it comes from the standard app's files, so a fork changes it there.
import {
  CLONE_COMMANDS,
  // ── quickdraw-template:start ──
  FORK_COMMAND,
  // ── quickdraw-template:end ──
  STACK_CHIPS,
} from "../../../web/src/components/landing/content";
import { FEATURE_SNIPPETS, sourceUrl } from "../../../web/src/components/landing/featureSnippets";
import {
  type SnippetLanguage,
  type Token,
  tokenize,
} from "../../../web/src/components/landing/tokens";
import { CORE_NPM_URL } from "../../../web/src/lib/site";

type Words = (typeof import("../../../web/src/messages/en.json"))["Landing"];
/** scripts/parts.ts writes these in here, as one string: esbuild would give an object to all pages. */
declare const LANDING: string;
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the build has written it from there
export const WORDS = JSON.parse(LANDING) as Words;

export { CORE_NPM_URL };
export const BUILT_WITH: readonly string[] = STACK_CHIPS;
export const COMMANDS: readonly string[] = CLONE_COMMANDS;
// ── quickdraw-template:start ──
export const FORK: string = FORK_COMMAND;
// ── quickdraw-template:end ──

/** Words of code in one color. */
export interface Piece {
  readonly id: number;
  readonly kind: Token["kind"];
  readonly says: string;
}
export interface Line {
  readonly id: number;
  readonly pieces: readonly Piece[];
}
/** Something that the starter has. */
export interface Feature {
  readonly id: string;
  readonly sign: string;
  readonly title: string;
  readonly short: string;
  readonly story: string;
  readonly path: string;
  /** Where its code is on GitHub. */
  readonly source: string;
  /** The first time it takes a moment, so nobody asks before somebody wants to read it. */
  readonly code: () => readonly Line[];
}

const SIGNS = [
  ["featRealtime", "⚡"],
  ["featAcl", "🛡️"],
  // ── quickdraw-game:start ──
  ["featGame", "🐍"],
  // ── quickdraw-game:end ──
  ["featAuth", "🔑"],
  ["featAdmin", "🗂️"],
  ["featTesting", "🧪"],
  ["featDeploy", "🚀"],
  ["featGuardrails", "🚧"],
  // ── quickdraw-template:start ──
  ["featFork", "🍴"],
  // ── quickdraw-template:end ──
] as const;

/** No box shows spaces at its end. So those stand at the beginning of the next one. */
function piecesOf(tokens: readonly Token[]): Piece[] {
  let spaces = "";
  return tokens.map(({ kind, text }, id) => {
    const words = text.trimEnd();
    const says = spaces + words;
    spaces = (words === "" ? spaces : "") + text.slice(words.length);
    return { id, kind, says };
  });
}
function linesOf(code: string, language: SnippetLanguage): Line[] {
  const lines: Token[][] = [[]];
  for (const { kind, text } of tokenize(code, language)) {
    for (const [k, part] of text.split("\n").entries()) {
      if (k > 0) lines.push([]);
      if (part !== "") lines.at(-1)?.push({ kind, text: part });
    }
  }
  return lines.map((tokens, id) => ({ id, pieces: piecesOf(tokens) }));
}

export const FEATURES: readonly Feature[] = SIGNS.flatMap(([id, sign]) => {
  const snippet = FEATURE_SNIPPETS[id];
  if (snippet === undefined) return [];
  const [title, short, story] = [WORDS[`${id}Title`], WORDS[`${id}Desc`], WORDS[`${id}Detail`]];
  let lines: readonly Line[] | undefined;
  const code = (): readonly Line[] => (lines ??= linesOf(snippet.code, snippet.language));
  return [{ id, sign, title, short, story, path: snippet.path, source: sourceUrl(snippet), code }];
});
