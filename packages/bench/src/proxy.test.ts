import { describe, expect, it } from "vitest";
import { mulberry32 } from "./prng.js";
import { makeJitterSampler } from "./proxy.js";

describe("the spike model", () => {
  it.each([20, 40])("brings one spike a second at %d chunks a second", (rate) => {
    let now = 0;
    const sample = makeJitterSampler(
      { kind: "spike", perSecond: 1, minMs: 30, maxMs: 120 },
      mulberry32(5),
      () => now,
    );
    const seconds = 2000;
    const spikes: number[] = [];
    for (let i = 0; i < seconds * rate; i++) {
      now += 1000 / rate;
      const ms = sample();
      if (ms > 0) spikes.push(ms);
    }
    expect(spikes.length / seconds).toBeGreaterThan(0.9);
    expect(spikes.length / seconds).toBeLessThan(1.1);
    expect(Math.min(...spikes)).toBeGreaterThanOrEqual(30);
    expect(Math.max(...spikes)).toBeLessThanOrEqual(120);
  });
});
