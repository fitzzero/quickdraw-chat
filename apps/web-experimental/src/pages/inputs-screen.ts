// The page with every input. Each of them holds a real value (inputs.ts), and one line here ties it to that.
import { fill } from "@fitzzero/quickdraw-ui/draw/fill";
import { type Around, type Open, onDesk, onPhone, sorry } from "./frame-screen";
import { type Days, type Each, type Mine, editsOfDays, editsOfEach, watchMine } from "./inputs";
import Drawing from "./inputs-drawing";
import { look } from "./inputs-look";
import { signedOut } from "./nowhere-screen";
import { type OurPage, type Setter, connection, frame } from "./pages";
import { isPhone } from "./windows";

const SIZES = [
  { id: "s", says: "Small" },
  { id: "m", says: "Medium" },
  { id: "l", says: "Large" },
] as const;

interface State extends Open, Mine {
  /** What somebody has changed until the server has it: where each saves by itself, and the two days. */
  readonly each: Each;
  readonly days: Days;
  /** So one sees each input as it is for somebody who may only read. */
  readonly isLocked: boolean;
}

/** Those that save by themselves. */
function singles({ row, each, isLocked }: State) {
  const its = each.of(row, { mayChange: !isLocked });
  const { value: seats, onChoose } = its.choice("seats");
  /** − and + save at once, as a choice does. How many there can be, only the server says. */
  const step = (by: number) =>
    seats === null || onChoose === null
      ? null
      : (): void => {
          onChoose(seats + by);
        };
  return {
    Name: its.text("name"),
    About: its.long("description"),
    Email: its.text("email", null),
    "One seat less": step(-1),
    Seats: its.number("seats"),
    "One seat more": step(1),
    Size: its.choice("size", SIZES),
    Packed: its.toggle("isPacked"),
  } as const;
}
/** The two days, and their buttons. */
function both({ row, days, isLocked }: State) {
  const its = days.of(row, { mayChange: !isLocked });
  return {
    From: its.text("startDate", null),
    Until: its.text("endDate", null),
    Days: its.wrong === undefined ? null : "not saved",
    "Why not": its.wrong,
    Save: its.save,
    "Take back": its.back,
  } as const;
}
/** Nobody reads that all is saved while something on the page isn't. */
function standsOf({ row, each, days }: State) {
  const all = [each, days];
  const isGoing = (["saving", "waiting"] as const).find((is) => all.some((one) => one.is === is));
  const isLeft = all.some((one) => one.of(row).back !== null);
  const isSaved = !isLeft && all.some((one) => one.is === "saved");
  return isGoing ?? (isSaved ? "saved" : null);
}

function stateOf({ who, isSlow, row, error }: Around & State) {
  if (row !== undefined) return "there";
  if (error !== undefined || who === "too old") return "failed";
  return isSlow ? (["loading", "slow"] as const) : "loading";
}
/** What is the page's own, on a desk as on a phone. */
const inputs = (now: Around & State, set: Setter<State>) =>
  ({
    "How it stands": standsOf(now),
    Mine: stateOf(now),
    ...singles(now),
    ...both(now),
    Lock: {
      on: now.isLocked,
      onToggle: (isLocked: boolean) => {
        set(() => ({ isLocked }));
      },
    },
    ...sorry(now, now.error, again),
  }) as const;

const [eachEdits, dayEdits] = [editsOfEach(connection), editsOfDays(connection)];
let watching: ReturnType<typeof watchMine> | undefined;
const again = (): void => {
  watching?.again();
};
const page: OurPage<"/inputs", State> = {
  tab: "Every input",
  skin: ({ puts }) => puts(look),
  // Whoever comes back sees at once what was there
  start: (_, before) => ({
    ...{ row: before?.row, error: undefined, isLocked: false },
    ...{ each: eachEdits.current(), days: dayEdits.current() },
  }),
  follow: (set) => {
    const hear = (): void => {
      set(() => ({ each: eachEdits.current(), days: dayEdits.current() }));
    };
    hear();
    watching = watchMine(connection, (mine) => {
      set(() => mine);
    });
    const ends = [watching.end, eachEdits.subscribe(hear), dayEdits.subscribe(hear)];
    return () => {
      for (const end of ends) end();
    };
  },
  show: (now, set) => {
    if (now.who === "nobody") return signedOut(now);
    const own = inputs(now, set);
    return isPhone(now)
      ? fill(Drawing, "Every input phone", { ...onPhone(now, frame, set), Main: own })
      : fill(Drawing, "Every input", { ...onDesk(now, frame, set), ...own });
  },
};
export default page;
export { look };
