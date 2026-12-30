// What somebody hears when the database gives no answer. Nobody knows then whether a write is stored,
// and that's what TIMEOUT says. Everything else keeps its error: what was never sent, and a read whose
// line broke. Why, is in .claude/rules/database-patterns.md ("When the database goes silent").

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { PrismaPg } from "@prisma/adapter-pg";
import type { Pool } from "pg";

/** What pg says when a query has run into `query_timeout`. It has no code. */
export const PG_SAYS = "Query read timeout";
/** What it says when the line breaks while a query waits for its answer. */
const PG_LOST = "Connection terminated unexpectedly";
/** What the adapter calls that when the system says it first (ECONNRESET, ETIMEDOUT). */
const LOST_KINDS = ["ConnectionClosed", "SocketTimeout"];
export const NO_ANSWER = "The database gave no answer";

/** Marks what the adapter throws. Prisma puts an error of its own around it, with the same code. */
const SILENT = "TIMEOUT";
export const isSilent = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === SILENT;

/**
 * Nobody knows whether a write that got no answer is stored. TIMEOUT says exactly
 * that to a caller, so a page looks before it says that something failed.
 */
export function noAnswer(cause: unknown): QuickdrawError {
  const error = new QuickdrawError(SILENT, NO_ANSWER);
  error.cause = cause;
  return error;
}

/** Whether a query on a connection that was there has no answer, so nobody knows what has become of it. */
function isUnanswered(error: Error): boolean {
  if (error.message === PG_SAYS || error.message === PG_LOST) return true;
  // The adapter hands on whatever else the system says about a line, such as EHOSTUNREACH. It was
  // there then. One that never came says "connect", and nothing was sent on it
  if ("syscall" in error) return error.syscall === "read" || error.syscall === "write";
  const { cause } = error;
  return (
    typeof cause === "object" &&
    cause !== null &&
    "kind" in cause &&
    LOST_KINDS.includes(String(cause.kind))
  );
}

/**
 * Nothing is sent before there's a connection, so nothing can be stored. But one that breaks while
 * it's being made has the same words for that as one that breaks later. Here it gets others.
 */
export function neverSent(error: Error): Error {
  const isLost =
    isUnanswered(error) ||
    ("code" in error && (error.code === "ECONNRESET" || error.code === "ETIMEDOUT"));
  if (!isLost) return error;
  return new Error(`No connection to the database: ${error.message}`, { cause: error });
}

type Adapter = Awaited<ReturnType<PrismaPg["connect"]>>;
type Asked = Pick<Adapter, "queryRaw" | "executeRaw">;

/** These store nothing. (One that calls a function that writes would. The app has none.) */
const STORES_NOTHING = /^\s*(?:SELECT|BEGIN)\b/i;
const MINUTE = 60_000;

/** Writes each line to the log once a minute at most. In a silence, all queries have the same to say. */
export function onceAMinute(): (line: string) => void {
  const logged = new Map<string, number>();
  return (line) => {
    const now = Date.now();
    if (now - (logged.get(line) ?? -Infinity) < MINUTE) return;
    logged.set(line, now);
    process.stderr.write(`[PG] ${line}\n`);
  };
}

/** Prisma's adapter, whose queries say TIMEOUT when nobody knows what has become of them. */
export class LimitedPg extends PrismaPg {
  constructor(
    pool: Pool,
    /** Hears why there was no answer, since Prisma drops that. */
    private readonly log: (why: string) => void,
  ) {
    super(pool);
  }

  public override async connect(): Promise<Adapter> {
    const adapter = this.saysTimeout(await super.connect());
    const start = adapter.startTransaction.bind(adapter);
    return Object.assign(adapter, {
      startTransaction: async (level?: Parameters<typeof start>[0]) =>
        this.saysTimeout(await this.answered("BEGIN", start(level))),
    });
  }

  /** The same connection. COMMIT is one of its queries. */
  private saysTimeout<One extends Asked>(one: One): One {
    const [query, execute] = [one.queryRaw.bind(one), one.executeRaw.bind(one)];
    return Object.assign(one, {
      queryRaw: (asked: Parameters<Asked["queryRaw"]>[0]) => this.answered(asked.sql, query(asked)),
      executeRaw: (asked: Parameters<Asked["executeRaw"]>[0]) =>
        this.answered(asked.sql, execute(asked)),
    });
  }

  private async answered<Answer>(sql: string, work: Promise<Answer>): Promise<Answer> {
    try {
      return await work;
    } catch (error) {
      if (!(error instanceof Error) || !isUnanswered(error)) throw error;
      // A page asks a read once more after any error but TIMEOUT. That's right when its line broke,
      // and wrong when it was slow
      if (error.message !== PG_SAYS && STORES_NOTHING.test(sql)) throw error;
      this.log(`${NO_ANSWER}: ${error.message}`);
      throw noAnswer(error);
    }
  }
}
