// Stand-in for `zod` in `@project/shared`'s browser build (`tsup.config.ts`).
// Contracts run their own `defineContract`, `crud.contract`, `sharing.contract`
// and `admin.contract` calls against this module, so nobody keeps a second list
// of contracts and every descriptor (`"entity"`, `nullable`, `listOf`, `watch`,
// collections, streams, events, channels) comes through untouched.
//
// No browser checks values with a contract schema: asking a stand-in to parse
// throws an explicit error rather than silently accepting anything.

const NO_BROWSER_SCHEMA =
  "Contract schemas are not sent to the browser; check browser values with a plain guard instead.";

function refuse(): never {
  throw new Error(NO_BROWSER_SCHEMA);
}

type Shapes = Readonly<Record<string, StandIn>>;

interface JsonProperty {
  readonly type?: string;
}

interface JsonObject {
  readonly type?: string;
  readonly properties?: Readonly<Record<string, JsonProperty>>;
}

function toJson(jsonType: string | undefined, shapes: Shapes | undefined): JsonObject {
  if (shapes === undefined) {
    return jsonType === undefined ? {} : { type: jsonType };
  }
  const properties: Record<string, JsonProperty> = {};
  for (const [key, field] of Object.entries(shapes)) {
    properties[key] = field.jsonType === undefined ? {} : { type: field.jsonType };
  }
  return { type: "object", properties };
}

class StandIn {
  public readonly jsonType: string | undefined;
  public readonly shapes: Shapes | undefined;
  public readonly "~standard": {
    readonly version: 1;
    readonly vendor: "quickdraw-browser";
    readonly validate: () => never;
    readonly jsonSchema: {
      readonly input: () => JsonObject;
      readonly output: () => JsonObject;
    };
  };

  constructor(jsonType?: string, shapes?: Shapes) {
    this.jsonType = jsonType;
    this.shapes = shapes;
    const json = (): JsonObject => toJson(this.jsonType, this.shapes);
    this["~standard"] = Object.freeze({
      version: 1,
      vendor: "quickdraw-browser",
      validate: refuse,
      jsonSchema: Object.freeze({ input: json, output: json }),
    });
  }

  public parse(): never {
    return refuse();
  }

  public safeParse(): never {
    return refuse();
  }

  public parseAsync(): Promise<never> {
    return Promise.reject(new Error(NO_BROWSER_SCHEMA));
  }

  public safeParseAsync(): Promise<never> {
    return Promise.reject(new Error(NO_BROWSER_SCHEMA));
  }

  public extend(more: Shapes): StandIn {
    return new StandIn("object", { ...this.shapes, ...more });
  }

  public merge(other: StandIn): StandIn {
    return new StandIn("object", { ...this.shapes, ...other.shapes });
  }

  public array(): StandIn {
    return new StandIn("array");
  }

  // Chainable modifiers and refinements: no runtime validation lives in the browser.
  public min(): this {
    return this;
  }
  public max(): this {
    return this;
  }
  public length(): this {
    return this;
  }
  public int(): this {
    return this;
  }
  public nonnegative(): this {
    return this;
  }
  public positive(): this {
    return this;
  }
  public negative(): this {
    return this;
  }
  public nonpositive(): this {
    return this;
  }
  public multipleOf(): this {
    return this;
  }
  public finite(): this {
    return this;
  }
  public safe(): this {
    return this;
  }
  public cuid(): this {
    return this;
  }
  public cuid2(): this {
    return this;
  }
  public uuid(): this {
    return this;
  }
  public ulid(): this {
    return this;
  }
  public nanoid(): this {
    return this;
  }
  public email(): this {
    return this;
  }
  public url(): this {
    return this;
  }
  public regex(): this {
    return this;
  }
  public trim(): this {
    return this;
  }
  public toLowerCase(): this {
    return this;
  }
  public toUpperCase(): this {
    return this;
  }
  public startsWith(): this {
    return this;
  }
  public endsWith(): this {
    return this;
  }
  public includes(): this {
    return this;
  }
  public datetime(): this {
    return this;
  }
  public optional(): this {
    return this;
  }
  public nullable(): this {
    return this;
  }
  public nullish(): this {
    return this;
  }
  public default(): this {
    return this;
  }
  public catch(): this {
    return this;
  }
  public readonly(): this {
    return this;
  }
  public refine(): this {
    return this;
  }
  public superRefine(): this {
    return this;
  }
  public check(): this {
    return this;
  }
  public transform(): this {
    return this;
  }
  public pipe(): this {
    return this;
  }
  public brand(): this {
    return this;
  }
  public describe(): this {
    return this;
  }
  public meta(): this {
    return this;
  }
  public partial(): this {
    return this;
  }
  public required(): this {
    return this;
  }
  public passthrough(): this {
    return this;
  }
  public strict(): this {
    return this;
  }
  public strip(): this {
    return this;
  }
}

const stringStandIn = (): StandIn => new StandIn("string");
const numberStandIn = (): StandIn => new StandIn("number");
const booleanStandIn = (): StandIn => new StandIn("boolean");
const unknownStandIn = (): StandIn => new StandIn();

function literalStandIn(value: unknown): StandIn {
  if (typeof value === "number") return numberStandIn();
  if (typeof value === "boolean") return booleanStandIn();
  return stringStandIn();
}

export const z = Object.freeze({
  string: stringStandIn,
  number: numberStandIn,
  int: numberStandIn,
  boolean: booleanStandIn,
  bigint: numberStandIn,
  date: stringStandIn,
  url: stringStandIn,
  uuid: stringStandIn,
  cuid: stringStandIn,
  cuid2: stringStandIn,
  ulid: stringStandIn,
  nanoid: stringStandIn,
  email: stringStandIn,
  enum: stringStandIn,
  literal: literalStandIn,
  any: unknownStandIn,
  unknown: unknownStandIn,
  null: (): StandIn => new StandIn("null"),
  undefined: unknownStandIn,
  void: unknownStandIn,
  never: unknownStandIn,
  array: (): StandIn => new StandIn("array"),
  tuple: (): StandIn => new StandIn("array"),
  record: (): StandIn => new StandIn("object"),
  object: (shapes: Shapes = {}): StandIn => new StandIn("object", shapes),
  looseObject: (shapes: Shapes = {}): StandIn => new StandIn("object", shapes),
  strictObject: (shapes: Shapes = {}): StandIn => new StandIn("object", shapes),
  union: unknownStandIn,
  discriminatedUnion: unknownStandIn,
  intersection: unknownStandIn,
  lazy: unknownStandIn,
  custom: unknownStandIn,
  iso: Object.freeze({
    datetime: stringStandIn,
    date: stringStandIn,
    time: stringStandIn,
    duration: stringStandIn,
  }),
  coerce: Object.freeze({
    string: stringStandIn,
    number: numberStandIn,
    boolean: booleanStandIn,
    date: stringStandIn,
  }),
});
