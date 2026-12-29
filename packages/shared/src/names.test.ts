// Names on one line: what goes, and above all what stays.
import { describe, expect, it } from "vitest";
import { userContract } from "./contracts/user.js";
import { oneLine } from "./names.js";

describe("a name", () => {
  it.each([
    ["a line break", "Ada\nBen", "Ada Ben"],
    ["several of them", "\r\nAda\r\n\r\n  Ben\u2028", "Ada Ben"],
    ["a tab", "Ada\tBen", "Ada Ben"],
    ["other signs for a machine", "A\u0000d\u001Ba\u0085Ben", "Ada Ben"],
    ...[
      "\u202A",
      "\u202B",
      "\u202C",
      "\u202D",
      "\u202E",
      "\u2066",
      "\u2067",
      "\u2068",
      "\u2069",
    ].map((sign): [string, string, string] => [
      `U+${(sign.codePointAt(0) ?? 0).toString(16).toUpperCase()}`,
      `Ada${sign}Ben`,
      "AdaBen",
    ]),
    ["signs without a width", "Ada\u200B\u2060\uFEFFBen", "AdaBen"],
    ["a soft hyphen", "L\u00FCden\u00ADscheidt", "L\u00FCdenscheidt"],
    ["a joiner between Latin letters", "A\u200Dd\uFE0F\u200Da", "Ada"],
    ["letters that only machines read", "Ada\u{E0052}\u{E0075}\u{E006E}", "Ada"],
    [
      "several of what says how one letter looks",
      "葛\u{E0100}\u{E0101}\u{E0102}城",
      "葛\u{E0100}城",
    ],
    ["half a letter", "Ada \uD83D", "Ada"],
    ["nothing that anybody sees", "\u3164\u2800\u200B", ""],
  ])("is on one line without %s", (_what, name, line) => {
    expect(oneLine(name)).toBe(line);
  });

  it.each([
    "Ada Lovelace",
    "Zoë Ångström-Nuñez",
    "Zoe\u0308",
    "O’Brien, Jr.",
    "محمد عبد الله",
    // with a joiner that has no width
    "می\u200Cخواهم",
    "ශ්\u200Dරී",
    "अनुष्का",
    // the joiner says how the last letter of a word looks
    "\u0D2E\u0D4B\u0D39\u0D28\u0D4D\u200D\u0D32\u0D3E\u0D32\u0D4D\u200D",
    "\u0D30\u0D3E\u0D2E\u0D28\u0D4D\u200D",
    "\u09B8\u09A4\u09CD\u09AF\u099C\u09BF\u09A4\u09CD\u200D",
    "\u0C30\u0C2E\u0C47\u0C37\u0C4D\u200C",
    "\u1830\u1820\u1837\u180E\u1820",
    "\u182D\u180B\u1820\u1828",
    "דוד",
    "山田\u3000太郎",
    "葛\u{E0100}城",
    "김민준",
    "Ada 👩🏽\u200D🚀",
    "👨\u200D👩\u200D👧 ❤\uFE0F\u200D🔥 1\uFE0F\u20E3",
    "🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F} 🇩🇪",
  ])("stays as it is: %s", (name) => {
    expect(oneLine(name)).toBe(name);
    expect(oneLine(oneLine(name))).toBe(name);
  });

  it("is on one line once it has come through the contract", () => {
    const { input } = userContract.methods.updateUser;
    const id = "cjld2cjxh0000qzrmn831i7rn";
    const nameFrom = (name: string): unknown => {
      const read = input.safeParse({ id, data: { name } });
      return read.success ? read.data.data.name : "refused";
    };
    expect(nameFrom("Ada\nBen\u202E ")).toBe("Ada Ben");
    expect(nameFrom("a".repeat(50))).toBe("a".repeat(50));
    expect(nameFrom("a".repeat(51))).toBe("refused");
    expect(nameFrom("\n\u200B")).toBe("refused");
  });
});
