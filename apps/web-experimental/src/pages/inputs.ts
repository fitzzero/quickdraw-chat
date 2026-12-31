// What I've chosen on the page with every input, live from the server, and what changes it. It knows no page, so
// a test runs it against the real one.
import { type EntityOf, QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  type EditsIn,
  type EntityHolding,
  type QuickdrawConnection,
  callMethod,
  editsOf,
  holdEntity,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import { inputsContract } from "@project/shared";
import { whyOf } from "../standard";

const update = { contract: inputsContract, method: "update", why: whyOf } as const;

/** Each of these saves by itself. */
export const editsOfEach = (connection: QuickdrawConnection) =>
  editsOf(liveStoreOf(connection), {
    ...update,
    // Nothing but a number ever goes to the server
    check: { seats: (seats) => (Number.isNaN(seats) ? "That's no number" : undefined) },
  });

/** The server says so when it's none. */
const isDay = (one: unknown): one is string =>
  typeof one === "string" && /^\d{4}-\d\d-\d\d$/u.test(one);
const isBefore = (one: unknown, other: unknown): boolean =>
  isDay(one) && isDay(other) && one < other;
/** Two days only make sense together, so they wait for a button. */
export const editsOfDays = (connection: QuickdrawConnection) =>
  editsOf(liveStoreOf(connection), {
    ...update,
    saves: "together",
    // Only what somebody has changed is looked at, and that can be either of the two
    check: {
      startDate: (startDate, { endDate }) =>
        isBefore(endDate, startDate) ? "That's after it ends" : undefined,
      endDate: (endDate, { startDate }) =>
        isBefore(endDate, startDate) ? "That's before it begins" : undefined,
    },
  });
export type Each = EditsIn<ReturnType<typeof editsOfEach>>;
export type Days = EditsIn<ReturnType<typeof editsOfDays>>;

type Row = EntityOf<typeof inputsContract>;
/** Nothing of it is there at first. */
export interface Mine {
  readonly row: Row | undefined;
  readonly error: unknown;
}
const GONE = new QuickdrawError("NOT_FOUND", "Somebody has deleted the row");

/**
 * My row, live until `end`. `hear` is told of it whenever it changes. The server makes it the first time: whoever asks
 * for one that isn't there only hears "forbidden", so this one asks for it to be made before anything else.
 */
export function watchMine(connection: QuickdrawConnection, hear: (mine: Mine) => void) {
  let held: EntityHolding<Row> | undefined;
  let hasEnded = false;
  const hold = (made: Row): EntityHolding<Row> => {
    const target = { contract: inputsContract, id: made.id };
    return holdEntity(liveStoreOf(connection), target, (now) => {
      const { data, isLoading, isRemoved, error } = now;
      hear({ row: isLoading ? made : data, error: isRemoved ? GONE : (error ?? undefined) });
    });
  };
  async function ask(): Promise<void> {
    try {
      const open = { contract: inputsContract, method: "open", input: {} } as const;
      const made = await callMethod(connection, open);
      if (hasEnded) return;
      if (held === undefined) held = hold(made);
      else await held.refresh();
    } catch (error) {
      if (!hasEnded) hear({ row: held?.current().data, error });
    }
  }
  const again = (): void => {
    void ask();
  };
  // It says so at once when there's a line, and with each new one. A row that is there comes back by itself
  const stop = connection.onHello(({ userId }) => {
    if (userId !== null && held?.current().data === undefined) again();
  });
  return {
    again,
    end: (): void => {
      hasEnded = true;
      stop();
      held?.release();
    },
  };
}
