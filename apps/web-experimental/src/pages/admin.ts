// The services that somebody may look after, live: those with the admin kit whose `adminMeta` answers
// them. It knows no page, so a test runs it against the real server.
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  type QuickdrawConnection,
  adminScreenOf,
  holdAdminServices,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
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

type Contract = (typeof contracts)[keyof typeof contracts];
type WithAdmin = Extract<Contract, { readonly methods: { readonly adminMeta: unknown } }>;
const WITH_ADMIN = Object.values(contracts).filter(
  (contract): contract is WithAdmin => "adminMeta" in contract.methods,
);

/** The server has said that this one isn't for them. Anything else that goes wrong is worth another question. */
const isNo = (error: unknown): boolean =>
  error instanceof QuickdrawError &&
  ["FORBIDDEN", "UNAUTHENTICATED", "NOT_FOUND"].includes(error.code);

/**
 * `show` hears of them once the rights are known, and whenever something changes, for as long as the
 * connection is there.
 */
export function watchServices(
  connection: QuickdrawConnection,
  show: (services: Services) => void,
): { readonly again: () => void } {
  const store = liveStoreOf(connection);
  let all: readonly Service[] | undefined;
  const isMine = (id: string): boolean => connection.getState().serviceAccess?.[id] === "Admin";

  // quickdraw-5.0 finding: `holdAdminServices` leaves out a service that gave no answer, and says neither why nor how to
  // ask again. It holds the same question as `adminMeta.hold`, so that one knows both, and asks nothing by itself
  /** Why some gave no answer. */
  function failures(asksAgain = false): readonly unknown[] {
    return WITH_ADMIN.filter(({ name }) => isMine(name)).flatMap((contract) => {
      const question = adminScreenOf(store, { contract }).adminMeta.hold(
        undefined,
        () => undefined,
      );
      const { error } = question.current();
      const hasFailed = error !== null && !isNo(error);
      if (hasFailed && asksAgain) void question.refresh();
      question.release();
      return hasFailed ? [error] : [];
    });
  }

  holdAdminServices(store, contracts, ({ services, isLoading }) => {
    // Nobody knows any rights before the server has said them, nor once the session has ended
    if (connection.getState().serviceAccess === null) return;
    if (isLoading) {
      // What is there stays until all of it is known, but for what somebody has no right to any more
      all = all?.filter(({ id }) => isMine(id));
      show({ all, isAsking: true });
      return;
    }
    const there = services.map(({ serviceName: id, displayName: name }) => ({ id, name }));
    const [error] = there.length === 0 ? failures() : [];
    all = error === undefined ? there : undefined;
    show({ all, isAsking: false, error });
  });
  return {
    /** Asks those again that gave no answer. */
    again: () => {
      failures(true);
    },
  };
}
