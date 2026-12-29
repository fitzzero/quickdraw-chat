/**
 * What somebody is called, on one line. Some signs show nothing by themselves: line breaks,
 * tabs, those that turn the direction of writing, those without a width. In a name, a space
 * takes the place of a line break or a tab, and the others leave nothing behind. A few of them
 * belong to ordinary names, and stay: what joins an emoji or two letters, and what says how the
 * letter before it looks.
 */

/** A mark on a letter that one sees. */
const MARK = String.raw`(?!\p{Default_Ignorable_Code_Point})\p{M}`;
/** A sign that nobody sees, where it belongs: */
const BELONGS = [
  // it joins two parts of an emoji, or says how two letters stand together, as in Persian and Sinhala
  String.raw`(?<=${MARK}|[\p{Extended_Pictographic}\p{Emoji_Modifier}]\uFE0F?|(?!\p{Script=Latin})\p{L})[\u200C\u200D](?=[\p{L}\p{M}\p{Extended_Pictographic}])`,
  // it says how the last letter of a word looks, as in Malayalam
  String.raw`(?<=${MARK})[\u200C\u200D](?![\u200C\u200D])`,
  // and how one of a Mongolian word does: one sign for the letter, and one for the gap after it
  String.raw`(?<=(?![\u180B-\u180F])\p{Script=Mongolian}[\u180B-\u180D\u180F]?)[\u180B-\u180F]`,
  // it says how an emoji or a Chinese letter looks, or makes a key of a number
  String.raw`(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Script=Han}])[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]`,
  String.raw`(?<=[0-9#*])\uFE0F(?=\u20E3)`,
  // it says whose flag this is, such as that of Scotland
  String.raw`(?<=\u{1F3F4})[\u{E0061}-\u{E007A}]{3,6}\u{E007F}`,
];
/** What nobody sees, one sign at a time. The last one is a letter of braille without a dot. */
const UNSEEN = String.raw`[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]`;
const SIGNS = new RegExp(`(${BELONGS.join("|")})|${UNSEEN}`, "gu");

/** The text with something else for each sign that nobody sees. */
export const showUnseen = (text: string, instead: (sign: string) => string): string =>
  text.replaceAll(SIGNS, (sign, belongs?: string) => belongs ?? instead(sign));

/** A name on one line. An ordinary one, in any language, stays as it is. */
export const oneLine = (name: string): string =>
  showUnseen(name, (sign) => (/[\t-\r\u0085\p{Zl}\p{Zp}]/u.test(sign) ? " " : ""))
    .replaceAll(/\s{2,}/gu, " ")
    .trim();
