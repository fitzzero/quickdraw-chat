// What stands in the place of zod in a browser (tsup.config.ts). The contracts run there as they are
// written, so the client knows every method, collection and event, and no page loads a schema.
//
// It has no list of what zod can do. Whatever makes a schema, or another one out of it, gives a stand-in,
// which keeps the names of its fields, because the admin kit reads them. Whatever checks a value, or says
// something about a schema, throws, so nobody goes on with an answer that isn't one. zod-browser.test.ts
// goes through all that the installed zod has.

type Fields = Readonly<Record<string, unknown>>;

const NOT_HERE =
  "Contract schemas are not sent to the browser; check browser values with a plain guard instead.";
const refuse = (): never => {
  throw new Error(NOT_HERE);
};
/** Whoever calls one of these wants to know something that only the schema could say. */
const ASKS =
  /^(?:safe)?(?:parse|validate|encode|decode)|^spa$|^is(?:Optional|Nullable)$|^toJSONSchema$/iu;
/** And whoever reads one of these does, too. */
const TELLS =
  /^(?:_?def|_zod|type|description|format|(?:min|max)(?:Length|Value|Date)|is(?:Int|Finite)|abort|options|enum|values?)$/u;

/** The fields of each stand-in for an object. */
const fieldsOf = new WeakMap<object, Fields>();
const isObject = (one: unknown): one is Fields =>
  (typeof one === "object" || typeof one === "function") && one !== null;
type Parts = readonly (readonly [string, PropertyDescriptor])[];
/** Without asking a field that is a getter: it leads to a schema that isn't there yet. */
const partsOf = (fields: Fields = {}): Parts =>
  Object.entries(Object.getOwnPropertyDescriptors(fields));
const joined = (parts: Parts): Fields =>
  Object.defineProperties<Record<string, unknown>>({}, Object.fromEntries(parts));

/** The fields of what this word makes out of a schema that has these. */
function fieldsAfter(
  word: string,
  fields: Fields | undefined,
  given: readonly Fields[],
): Fields | undefined {
  const [first] = given;
  if (first === undefined) return fields;
  switch (word) {
    case "object":
    case "looseObject":
    case "strictObject":
      return first;
    case "extend":
    case "safeExtend":
      return joined([...partsOf(fields), ...partsOf(first)]);
    case "merge":
      return joined([...partsOf(fields), ...partsOf(fieldsOf.get(first))]);
    case "pick":
      return joined(partsOf(fields).filter(([name]) => name in first));
    case "omit":
      return joined(partsOf(fields).filter(([name]) => !(name in first)));
    default:
      // Those of another schema that it goes around, such as a list of it
      return fields ?? given.map((one) => fieldsOf.get(one)).find(isObject);
  }
}

/**
 * Something of a schema, or of zod itself. With a `word`, somebody has written that after a dot: it can be
 * called, and gives what the word makes.
 */
function standIn(isSchema: boolean, fields?: Fields, word = ""): object {
  // The server checks what the fields are. Only their names count here
  const json = (): object => ({
    type: "object",
    properties: Object.fromEntries(partsOf(fields).map(([name]) => [name, { type: "string" }])),
  });
  const standard = {
    ...{ version: 1, vendor: "quickdraw-browser", validate: refuse },
    jsonSchema: { input: json, output: json },
  };
  const answers: ProxyHandler<object> = {
    has: (_, name) => name === "~standard",
    get: (plain, name): unknown => {
      if (name === "~standard") return standard;
      // What anything has. It has no `then`, or an `await` would never end
      if (typeof name === "symbol" || name === "then" || name in Object.prototype) {
        return Reflect.get(plain, name);
      }
      if (name === "shape" && fields) return fields;
      if (name === "apply") return (change: (schema: object) => unknown) => change(made);
      if (isSchema && TELLS.test(name)) return refuse();
      return ASKS.test(name) ? refuse : standIn(isSchema, fields, name);
    },
    apply: (_, _self, given) => standIn(true, fieldsAfter(word, fields, given.filter(isObject))),
  };
  // Only what goes around a function can be called
  const made = new Proxy(word === "" ? {} : refuse, answers);
  if (fields) fieldsOf.set(made, fields);
  return made;
}

export const z = standIn(false);
