import { vi } from "vitest";

/** What a test waits for has this long, as in Testing Library (the web's `dom-setup.ts`) */
export const PATIENCE = 5_000;

const PATIENT = Symbol.for("project.patientWait");

/**
 * Gives `vi.waitFor` five seconds where a call names no timeout. Vitest's own limit is one
 * second, which a busy computer needs now and then, and there is no setting for it. The
 * set-up files call this, and one worker can load two of them: the second call does nothing.
 */
export function waitPatiently(): void {
  const waitFor = vi.waitFor;
  if (PATIENT in waitFor) return;
  const patient: typeof vi.waitFor = async (callback, options = {}) =>
    waitFor(
      callback,
      typeof options === "number" ? options : { ...options, timeout: options.timeout ?? PATIENCE },
    );
  vi.waitFor = Object.assign(patient, { [PATIENT]: true });
}
