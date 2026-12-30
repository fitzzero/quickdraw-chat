// The way to the database: a pool of connections and Prisma's client on it.
//
// A line to the database can go dead without anybody saying so, for example when
// a proxy in between drops it. So no query waits longer than the limit. What that
// takes beside pg's `query_timeout`, and why without it writes get lost, is in
// .claude/rules/database-patterns.md ("When the database goes silent").

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { Pool, type PoolClient } from "pg";
import { PrismaClient } from "../prisma/generated/prisma/client.js";
import {
  isSilent,
  LimitedPg,
  neverSent,
  NO_ANSWER,
  noAnswer,
  onceAMinute,
  PG_SAYS,
} from "./answers.js";

/**
 * How long one query may take without DB_QUERY_TIMEOUT_MS. The longest that the
 * app itself allows is 20 s, for the delete of a chat or an account, and one query
 * can need all of that. A caller hears TIMEOUT after 30 s, whatever happens here.
 */
const LIMIT_MS = 20_000;
const [LEAST_MS, MOST_MS] = [1_000, 3_600_000];

/** What the pool says when it has no connection for a request in time. */
const NO_ROOM = "timeout exceeded when trying to connect";
/** Why the pool lets go of a connection that nobody was using. */
const RESTED = "It rested while the database was silent";

/** Why the API must not start with this DB_QUERY_TIMEOUT_MS, or `null`. pg would take a wrong one for no limit. */
export function queryLimitProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  const { DB_QUERY_TIMEOUT_MS: set = "" } = env;
  if (set === "") return null;
  const isWhole = /^\d+$/.test(set) && Number(set) >= LEAST_MS && Number(set) <= MOST_MS;
  if (isWhole) return null;
  return `DB_QUERY_TIMEOUT_MS has to be a whole number of milliseconds from ${LEAST_MS} to ${MOST_MS}, not "${set}"`;
}

/** How long one query may take, in milliseconds. */
export function queryLimit(): number {
  const problem = queryLimitProblem();
  if (problem !== null) throw new Error(problem);
  return Number(process.env.DB_QUERY_TIMEOUT_MS ?? "") || LIMIT_MS;
}

type Connected = (
  error: Error | undefined,
  client: PoolClient | undefined,
  done: (release?: unknown) => void,
) => void;

/** Its own `query` comes by `connect` as well, with a function that hears of the connection. */
class LimitedPool extends Pool {
  public override connect(): Promise<PoolClient>;
  public override connect(heard: Connected): void;
  public override connect(heard?: Connected): Promise<PoolClient> | undefined {
    if (heard === undefined) {
      return super.connect().catch((error: unknown) => {
        throw error instanceof Error ? neverSent(error) : error;
      });
    }
    super.connect((error, client, done) => {
      heard(error && neverSent(error), client, done);
    });
    return undefined;
  }
}

/** Lets go of every connection that may be dead, or that has something open. */
function keepWell(pool: Pool, limitMs: number): void {
  /** Since when each one rests. */
  const resting = new Map<PoolClient, number>();
  pool.on("acquire", (client) => resting.delete(client));
  pool.on("remove", (client) => resting.delete(client));
  // Without an error, pg says null or nothing
  pool.on("release", (error: unknown, client) => {
    // Prisma gives a connection back without an error when neither a query nor the ROLLBACK after
    // it got an answer. Whatever somebody else wrote next would land in that open transaction, and
    // nobody would ever commit it. The pool drops a connection that ends in here
    const isOpen = client.getTransactionStatus() !== "I";
    if (isOpen) void client.end();
    const isDead = error instanceof Error && error.message === PG_SAYS;
    if (!isOpen && !isDead) {
      if (!(error instanceof Error)) resting.set(client, Date.now());
      return;
    }
    // Those that have rested since before that query are as dead, most likely. Each of them would
    // cost another request its time. The pool drops one that says it has an error
    const before = Date.now() - limitMs;
    for (const [idle, since] of [...resting]) {
      if (since > before) continue;
      resting.delete(idle);
      idle.emit("error", new Error(RESTED));
      // The pool says goodbye and waits for an answer, which never comes on a dead line
      idle.connection.stream.destroy();
    }
  });
}

/** What the client logs beside its errors: warnings, and every statement. */
export type Logs = readonly ("query" | "warn")[];

interface Options {
  readonly limitMs: number;
  /** The most connections, and how many stay open without work. */
  readonly max?: number;
  readonly min?: number;
  /** How long a request waits for a connection, in milliseconds. */
  readonly connectMs?: number;
  readonly logs?: Logs;
}

/** Prisma's client on a pool of its own. Whoever opens it ends both. */
export function openDatabase(
  connectionString: string,
  { limitMs, max = 20, min = 5, connectMs = 10_000, logs = [] }: Options,
): { readonly client: PrismaClient; readonly pool: Pool } {
  const pool = new LimitedPool({
    connectionString,
    max,
    min,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: connectMs,
    query_timeout: limitMs,
    // The system asks a line that rests whether it's still there, and ends a dead one
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    // When a line dies, the database can go on for hours without knowing. Meanwhile it would keep
    // the rows locked that an open transaction there has written, for everybody. Said by a
    // statement, since a pooler in between may refuse it among the settings of a connection
    // oxlint-disable-next-line typescript/no-misused-promises -- pg-pool waits for the promise, and its types don't say so
    onConnect: async (client): Promise<void> => {
      // The others are for the database, too. It would keep each dead connection for two hours, and
      // after a few silences have no room for new ones. It asks one that rests whether it's still
      // there. One that hasn't confirmed what was sent isn't asked, so that has a limit of its own.
      //
      // It also stops a query that we have given up, or each new try would add one more to its work.
      // We come first, and it follows a moment later: its own word would be an error like any other,
      // after which a page asks the same slow read once more
      await client.query(
        [
          `SET idle_in_transaction_session_timeout = ${String(limitMs)}`,
          `SET statement_timeout = ${String(Math.ceil(limitMs * 1.05))}`,
          "SET tcp_keepalives_idle = 30",
          "SET tcp_keepalives_interval = 10",
          "SET tcp_keepalives_count = 3",
          "SET tcp_user_timeout = 60000",
        ].join("; "),
      );
    },
  });
  keepWell(pool, limitMs);
  pool.on("error", (err) => {
    // stderr intentional — this fires outside request context when an idle
    // client encounters a backend termination or network drop.
    if (err.message !== RESTED)
      process.stderr.write(`[PG Pool] Unexpected idle client error: ${err.message}\n`);
  });

  const log = onceAMinute();
  const client = new PrismaClient({
    adapter: new LimitedPg(pool, log),
    log: [{ emit: "event", level: "error" }, ...logs],
    // How many compiled query plans stay in memory, one per query shape
    // (Prisma's default is 1,000). It bounds their number, not their size: a
    // plan grows with the rows of its createMany and the length of its `in`
    // list, so lists a caller sends are bounded in their contracts too. 0
    // turns the cache off, and every query is compiled again.
    queryPlanCacheMaxSize: 256,
  });
  client.$on("error", ({ message }) => {
    // Not a line for each query. quickdraw logs each call that failed, with its method, and
    // `LimitedPg` why there was no answer
    if (message.includes(NO_ANSWER)) return;
    if (message.includes(NO_ROOM)) log(NO_ROOM);
    else process.stderr.write(`prisma:error ${message}\n`);
  });
  // COMMIT is no operation of the client. What the adapter throws there arrives as it is
  const told = client.$extends({
    query: {
      $allOperations: async ({ args, query }): Promise<unknown> => {
        try {
          const answer: unknown = await query(args);
          return answer;
        } catch (error) {
          throw isSilent(error) && !(error instanceof QuickdrawError) ? noAnswer(error) : error;
        }
      },
    },
  });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an extension that only looks at errors leaves every method as it is, and `$on`, which its type lacks, nobody calls after this
  return { client: told as unknown as PrismaClient, pool };
}
