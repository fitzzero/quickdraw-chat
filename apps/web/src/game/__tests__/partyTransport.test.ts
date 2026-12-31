/**
 * What the party's wire makes of the lists `holdStream` shows, with the feeds
 * played by the test: the real ones, over a link to a host, are in
 * src/__tests__/game-transport.int.test.tsx.
 */

import type { GameDeathEvent, GamePlayerMeta, GameWire, WorldSnapshot } from "@project/shared";
import type { LiveData, StreamSnapshot } from "@fitzzero/quickdraw-core/client/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PartyTransport } from "../wire/partyTransport";

/** A feed the test plays: what it shows, and what the transport did with it. */
interface Feed {
  shown: StreamSnapshot<unknown>;
  listener: (snapshot: StreamSnapshot<never>) => void;
  released: boolean;
  refreshes: number;
}

const core = vi.hoisted(() => ({
  /** The feeds held, by stream, the newest last. */
  feeds: [] as (Feed & { stream: string; scope: string })[],
  /** What a feed shows when it is held: someone else's, or none yet. */
  already: {} as Record<string, readonly unknown[]>,
  sent: [] as unknown[],
}));

vi.mock("@fitzzero/quickdraw-core/client/core", () => ({
  channelOf: () => ({ send: (payload: unknown) => core.sent.push(payload) }),
  holdStream: (
    _live: unknown,
    { stream, scope }: { stream: string; scope: string },
    listener: Feed["listener"],
  ) => {
    const items = core.already[stream];
    const feed = {
      stream,
      scope,
      listener,
      shown: { items: items ?? [], isLoading: items === undefined, error: null },
      released: false,
      refreshes: 0,
    };
    core.feeds.push(feed);
    return {
      current: () => feed.shown,
      refresh: () => {
        feed.refreshes += 1;
        return Promise.resolve();
      },
      release: () => {
        feed.released = true;
      },
    };
  },
}));

const WORLD = "party-1";
const BOUNDS = { w: 2400, h: 2400 };
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the stubs above never read it
const LIVE = {} as LiveData;

interface Recorder extends GameWire {
  followed: string[];
  snapshots: WorldSnapshot[];
  keyframes: WorldSnapshot[];
  deaths: GameDeathEvent[];
  gone: string[];
}

function recorder(): Recorder {
  const r: Recorder = {
    followed: [],
    snapshots: [],
    keyframes: [],
    deaths: [],
    gone: [],
    follow: (serverId) => r.followed.push(serverId),
    snapshot: (snapshot) => r.snapshots.push(snapshot),
    keyframe: (keyframe) => r.keyframes.push(keyframe),
    death: (death) => r.deaths.push(death),
    left: (id) => r.gone.push(id),
  };
  return r;
}

const keyframe = (tick: number): WorldSnapshot => ({
  tick,
  players: [],
  food: [{ tick, spawned: [{ id: "f1", x: 1, y: 2, v: 1 }] }],
});
const snapshot = (tick: number): WorldSnapshot => ({ tick, t: tick * 50, players: [] });

function feedOf(stream: string): Feed {
  const feed = core.feeds.filter((each) => each.stream === stream).at(-1);
  if (feed === undefined) throw new Error(`${stream} is not held`);
  return feed;
}

/** Shows the feed's holder a list. */
function show(stream: string, items: readonly unknown[], error: Error | null = null): void {
  const feed = feedOf(stream);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the items are the stream's own
  feed.shown = { items, isLoading: false, error } as StreamSnapshot<unknown>;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as above
  feed.listener(feed.shown as StreamSnapshot<never>);
}

async function started(
  options: { onPlayer?: (meta: GamePlayerMeta) => void; onError?: (error: Error) => void } = {},
): Promise<{ transport: PartyTransport; wire: Recorder }> {
  const transport = new PartyTransport({ live: LIVE, worldId: WORLD, bounds: BOUNDS, ...options });
  const wire = recorder();
  transport.setReady(true);
  await transport.start(wire);
  return { transport, wire };
}

const ticks = (snapshots: readonly WorldSnapshot[]): number[] => snapshots.map((s) => s.tick);

describe("PartyTransport", () => {
  beforeEach(() => {
    core.feeds = [];
    core.already = {};
    core.sent = [];
  });

  it("joins nothing itself: the page did; it answers the bounds and follows the party's host", async () => {
    const transport = new PartyTransport({ live: LIVE, worldId: WORLD, bounds: BOUNDS });
    const wire = recorder();
    expect(await transport.start(wire)).toEqual({ bounds: BOUNDS });
    expect(wire.followed).toEqual(["party:party-1"]);
    expect(transport.needsKeyframe).toBe(false);
  });

  it("holds the party's two feeds while it runs and the party is served, once each", async () => {
    const transport = new PartyTransport({ live: LIVE, worldId: WORLD, bounds: BOUNDS });
    await transport.start(recorder());
    expect(core.feeds).toEqual([]);
    transport.setReady(true);
    transport.setReady(true);
    expect(core.feeds.map(({ stream, scope }) => [stream, scope])).toEqual([
      ["partyWorld", WORLD],
      ["partyEvents", WORLD],
    ]);
    transport.setReady(false);
    expect(core.feeds.every((feed) => feed.released)).toBe(true);
    transport.setReady(true);
    expect(core.feeds).toHaveLength(4);
    transport.close();
    expect(core.feeds.every((feed) => feed.released)).toBe(true);
    // closed: ready alone holds nothing
    transport.setReady(true);
    expect(core.feeds).toHaveLength(4);
  });

  it("hands each item on once: a seed as a keyframe, a tick as a snapshot", async () => {
    const { wire } = await started();
    const items = [keyframe(10), snapshot(11)];
    show("partyWorld", items);
    show("partyWorld", [...items, snapshot(12), snapshot(13)]);
    expect(ticks(wire.keyframes)).toEqual([10]);
    expect(ticks(wire.snapshots)).toEqual([11, 12, 13]);
    // a list that lost its oldest items still holds the last one handled
    show("partyWorld", [...feedOf("partyWorld").shown.items.slice(2), snapshot(14)]);
    expect(ticks(wire.snapshots)).toEqual([11, 12, 13, 14]);
  });

  it("takes a list that a new seed replaced as a whole", async () => {
    const { wire } = await started();
    show("partyWorld", [keyframe(10), snapshot(11), snapshot(12)]);
    show("partyWorld", [keyframe(12), snapshot(13)]);
    expect(ticks(wire.keyframes)).toEqual([10, 12]);
    expect(ticks(wire.snapshots)).toEqual([11, 12, 13]);
  });

  it("hands nothing on twice when the list was empty for a moment", async () => {
    const { wire } = await started();
    const items = [keyframe(10), snapshot(11)];
    show("partyWorld", items);
    show("partyWorld", []);
    show("partyWorld", items);
    expect(ticks(wire.keyframes)).toEqual([10]);
    expect(ticks(wire.snapshots)).toEqual([11]);
  });

  it("skips what a world feed held before it shows, and asks for the world now", async () => {
    const old = [keyframe(10), snapshot(11)];
    core.already = { partyWorld: old };
    const { wire } = await started();
    expect(feedOf("partyWorld").refreshes).toBe(1);
    show("partyWorld", old);
    expect(wire.keyframes).toEqual([]);
    expect(wire.snapshots).toEqual([]);
    show("partyWorld", [keyframe(20)]);
    expect(ticks(wire.keyframes)).toEqual([20]);
  });

  it("takes all that an events feed held before it shows: its seed names the players", async () => {
    const joined = { kind: "joined", id: "p1", name: "Ada", hue: 10 };
    core.already = { partyEvents: [joined] };
    const players: GamePlayerMeta[] = [];
    await started({ onPlayer: (meta) => players.push(meta) });
    expect(feedOf("partyEvents").refreshes).toBe(0);
    show("partyEvents", [joined]);
    expect(players.map((p) => p.id)).toEqual(["p1"]);
  });

  it("routes the party's events as the world's", async () => {
    const players: GamePlayerMeta[] = [];
    const { wire } = await started({ onPlayer: (meta) => players.push(meta) });
    show("partyEvents", [
      { kind: "joined", id: "p2", name: "Bo", hue: 120 },
      { kind: "death", id: "p2", len: 7, by: { id: "npc-0", name: "Wormy" }, contact: "head" },
      { kind: "left", id: "p2" },
      { kind: "leaderboard", entries: [], rttMs: {}, fairLinkMs: null },
    ]);
    expect(players).toEqual([{ id: "p2", name: "Bo", hue: 120 }]);
    // the death names its killer, as the world's does
    expect(wire.deaths).toStrictEqual([
      { id: "p2", len: 7, by: { id: "npc-0", name: "Wormy" }, contact: "head" },
    ]);
    expect(wire.gone).toEqual(["p2"]);
  });

  it("sends input while it holds the feeds, and drops it otherwise", async () => {
    const frames = [{ seq: 1, dx: 1, dy: 0, boost: false }];
    const transport = new PartyTransport({ live: LIVE, worldId: WORLD, bounds: BOUNDS });
    transport.sendInput(frames);
    transport.setReady(true);
    await transport.start(recorder());
    transport.sendInput(frames);
    transport.close();
    transport.sendInput(frames);
    expect(core.sent).toEqual([{ frames }]);
  });

  it("asks the world feed again for a keyframe, and needs no feed to ask", async () => {
    const { transport } = await started();
    await transport.requestKeyframe();
    expect(feedOf("partyWorld").refreshes).toBe(1);
    expect(feedOf("partyEvents").refreshes).toBe(0);
    transport.close();
    await transport.requestKeyframe();
    expect(feedOf("partyWorld").refreshes).toBe(1);
  });

  it("hands a refused feed to the client", async () => {
    const errors: Error[] = [];
    await started({ onError: (error) => errors.push(error) });
    show("partyWorld", [], new Error("No app room serves scope party-1"));
    expect(errors.map((e) => e.message)).toEqual(["No app room serves scope party-1"]);
  });
});
