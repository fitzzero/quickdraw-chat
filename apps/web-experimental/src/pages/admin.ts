// The services that somebody may look after, live: those with the admin kit whose `adminMeta` answers
// them. It knows no page, so a test runs it against the real server.
//
// quickdraw-5.0 finding: `useAdminServices` is React's, and `/client/core` has nothing like it. Once that
// has `holdAdminServices`, it takes the place of this file.
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { type QuickdrawConnection, callData } from "@fitzzero/quickdraw-core/client/core";
import { contracts } from "@project/shared";

export interface Service {
  /** Its name on the wire, which is also the last part of its page's address. */
  readonly id: string;
  /** What people call it. */
  readonly name: string;
}
export interface Services {
  /** Nothing, as long as nobody knows them. None at all is an answer, too. */
  readonly all?: readonly Service[];
  /** Somebody has a right to one more, and its name is still on its way. */
  readonly isAsking: boolean;
  /** Why nobody knows them. */
  readonly error?: unknown;
}

/** All that have the admin kit, in the order of the standard app. */
const WITH_ADMIN: readonly string[] = Object.values(contracts)
  .filter(({ methods }) => "adminMeta" in methods)
  .map(({ name }) => name);

/** The server has said that this one isn't for them. Anything else that goes wrong is worth another question. */
const isNo = (error: unknown): boolean =>
  error instanceof QuickdrawError &&
  ["FORBIDDEN", "UNAUTHENTICATED", "NOT_FOUND"].includes(error.code);

/** One question to a service, and what became of it. */
interface Question {
  is: "asked" | "refused" | "failed" | Service;
  error?: unknown;
}

/**
 * Asks each of them once, and anew when somebody gets a right to it again. `show` hears of it now, if
 * the rights are known, and whenever something changes, for as long as the connection is there.
 */
export function watchServices(
  connection: QuickdrawConnection,
  show: (services: Services) => void,
): { readonly again: () => void } {
  const questions = new Map<string, Question>();
  let all: readonly Service[] | undefined;

  function tell(): void {
    const now = WITH_ADMIN.flatMap((id) => questions.get(id) ?? []);
    const isAsking = now.some(({ is }) => is === "asked");
    if (isAsking) {
      // What is there stays until all of it is known, but for what somebody has no right to any more
      all = all?.filter(({ id }) => questions.has(id));
      show({ all, isAsking });
      return;
    }
    const there = now.flatMap(({ is }) => (typeof is === "string" ? [] : [is]));
    const failed = now.find(({ is }) => is === "failed");
    all = there.length === 0 && failed ? undefined : there;
    show({ all, isAsking, error: all === undefined ? failed?.error : undefined });
  }

  async function ask(id: string): Promise<void> {
    const question: Question = { is: "asked" };
    questions.set(id, question);
    const call = { service: id, method: "adminMeta", kind: "query", input: {} } as const;
    try {
      const { displayName } = await callData<{ displayName: string }>(connection, call);
      question.is = { id, name: displayName };
    } catch (error) {
      question.is = isNo(error) ? "refused" : "failed";
      question.error = error;
    }
    // The right to it can have gone meanwhile, and come again
    if (questions.get(id) === question) tell();
  }

  function look(): void {
    const { serviceAccess } = connection.getState();
    // Nobody knows any rights before the server has said them, nor once the session has ended
    if (serviceAccess === null) return;
    const mine = WITH_ADMIN.filter((id) => serviceAccess[id] === "Admin");
    for (const id of questions.keys()) if (!mine.includes(id)) questions.delete(id);
    for (const id of mine) if (!questions.has(id)) void ask(id);
    tell();
  }
  /** Asks those again that gave no answer. */
  function again(): void {
    for (const [id, { is }] of questions) if (is === "failed") questions.delete(id);
    look();
  }

  connection.subscribe(look);
  // After a lost connection as well
  connection.onHello(again);
  look();
  return { again };
}
