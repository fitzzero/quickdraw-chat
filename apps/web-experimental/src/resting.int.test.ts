// Which of the pages that somebody has left goes on listening, and for how long.
import { expect, it } from "vitest";
import { Resting } from "./resting";

it("ends the one that was left first once there are too many, and none that somebody is at", () => {
  const resting = new Resting(2);
  const ended: string[] = [];
  const leave = (id: string): void => {
    resting.leave(id, () => ended.push(id));
  };
  leave("one");
  leave("two");
  expect(ended).toEqual([]);
  resting.wake("one");
  leave("three");
  expect(ended).toEqual([]);
  // It was left last now
  leave("one");
  expect(ended).toEqual(["two"]);
  leave("four");
  expect(ended).toEqual(["two", "three"]);
});
