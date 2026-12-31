// What the set-up files make of vi.waitFor (utils/patient-wait.ts)
import { describe, expect, it, vi } from "vitest";
import { waitPatiently } from "./utils/patient-wait.js";

/** Something that is there only after vitest's own limit of one second */
function slow(): () => void {
  const start = performance.now();
  return () => {
    expect(performance.now() - start).toBeGreaterThan(1_200);
  };
}

function never(): void {
  throw new Error("not there");
}

describe("vi.waitFor", () => {
  it("waits longer than a second when a call names no timeout", async () => {
    await Promise.all([vi.waitFor(slow()), vi.waitFor(slow(), { interval: 20 })]);
  });

  it.each([80, { timeout: 80 }])("keeps the timeout that a call names: %j", async (options) => {
    const start = performance.now();
    await expect(vi.waitFor(never, options)).rejects.toThrow("not there");
    // Far below the five seconds, and with room for a busy computer
    expect(performance.now() - start).toBeLessThan(2_500);
  });

  it("is wrapped once, however many set-up files ask for it", () => {
    const { waitFor } = vi;
    waitPatiently();
    expect(vi.waitFor).toBe(waitFor);
  });
});
