// The services that somebody may look after, live: those with the admin kit whose `adminMeta` answers
// them. It knows no page, so a test runs it against the real server.
import {
  type QuickdrawConnection,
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

  const held = holdAdminServices(store, contracts, ({ services, isLoading, error: failure }) => {
    // Nobody knows any rights before the server has said them, nor once the session has ended
    if (connection.getState().serviceAccess === null) return;
    if (isLoading) {
      // What is there stays until all of it is known, but for what somebody has no right to any more
      all = all?.filter(({ id }) => isMine(id));
      show({ all, isAsking: true });
      return;
    }
    const there = services.map(({ serviceName: id, displayName: name }) => ({ id, name }));
    // Whoever sees some of them needs no reason for the others
    const error = there.length === 0 && failure !== null ? failure : undefined;
    all = error === undefined ? there : undefined;
    show({ all, isAsking: false, error });
  });
  return {
    /** Asks those again that gave no answer. */
    again: () => {
      void held.refresh();
    },
  };
}
