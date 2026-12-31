/**
 * The world's wire for the web client, over live data of a quickdraw
 * connection and without a React hook, so a feed of 40 ticks a second
 * renders no component: `holdStream` holds the world stream (its seed a
 * keyframe, asked again with `refresh()`), whose items one SnapshotDecoder
 * unpacks (kept across subscriptions, reset for another server's world);
 * `onEvent` hears deaths, leaves and joins; `channelOf` sends the input. In
 * the page the live data is the provider's (`useQuickdraw().live`), and the
 * socket is already in the world's room: GameSurface's useJoin calls
 * watchWorld on every connection, and joinGame while the user plays, so this
 * transport never joins; the world's bounds come from the join's bootstrap.
 * In bench mode (`join: "self"`) it joins and respawns itself on a
 * connection of its own.
 */

import type { HelloFrame } from "@fitzzero/quickdraw-core";
import {
  callData,
  channelOf,
  holdStream,
  onEvent,
  type LiveChannel,
  type LiveData,
  type QuickdrawConnection,
  type StreamHolding,
} from "@fitzzero/quickdraw-core/client/core";
import type {
  GameBootstrap,
  GameInput,
  GameInputs,
  GameJoin,
  GamePlayerMeta,
  GameTransport,
  GameWire,
  PackedWorldItem,
  WorldBootstrap,
} from "@project/shared";
import { GLOBAL_WORLD_ID, SnapshotDecoder, gameContract } from "@project/shared";
import { NewItems } from "./newItems";

const WORLD = { worldId: GLOBAL_WORLD_ID };
const CONNECT_TIMEOUT_MS = 30_000;

export interface PageTransportOptions {
  /** The live data to play on: the page's (`useQuickdraw().live`), or a store of bench mode's own connection. */
  live: LiveData;
  /**
   * How the socket got into the world's room. `page`: the page's own join
   * calls did and do; the bootstrap watchWorld answered gives the bounds.
   * `self`: this transport calls joinGame and respawn itself (bench mode: a
   * connection of its own, no dialog).
   */
  join: { kind: "page"; bootstrap: () => WorldBootstrap | null } | { kind: "self" };
  /** The user the socket acts for: whose snake is the local one (null: a spectator). */
  userId: string | null;
  /** A player's name and hue: the bootstrap's players, then each `playerJoined`. */
  onPlayer?: (meta: GamePlayerMeta) => void;
}

export class PageTransport implements GameTransport {
  /** Unpacks the world stream: kept across resubscribes, reset for another server's world. */
  private readonly decoder = new SnapshotDecoder();
  private serverId: string | null = null;
  /** The world stream while the client runs. */
  private world: StreamHolding<PackedWorldItem> | null = null;
  private readonly input: LiveChannel<GameInputs>;
  private readonly cleanups: (() => void)[] = [];
  private closed = false;

  constructor(private readonly opts: PageTransportOptions) {
    this.input = channelOf(opts.live, { contract: gameContract, channel: "input" });
  }

  public get needsKeyframe(): boolean {
    return this.decoder.needsKeyframe;
  }

  public async start(wire: GameWire, spectator: boolean): Promise<GameJoin> {
    const { live, join } = this.opts;
    const { connection } = live;

    // The hello names the server (another one has another id table and a
    // world whose ticks start over) and comes with every connection, before
    // the seed that the stream's new subscription brings. A connection
    // already up hands a new listener its hello at once (in a microtask)
    const onHello = (hello: HelloFrame): void => {
      if (hello.serverId !== this.serverId) this.decoder.reset();
      this.serverId = hello.serverId;
      wire.follow(hello.serverId);
    };
    this.cleanups.push(connection.onHello(onHello));
    this.holdWorld(wire);
    const held = [
      onEvent(live, { contract: gameContract, event: "death" }, (death) => {
        wire.death(death);
      }),
      onEvent(live, { contract: gameContract, event: "playerLeft" }, ({ id }) => {
        wire.left(id);
      }),
      onEvent(live, { contract: gameContract, event: "playerJoined" }, (meta) => {
        this.opts.onPlayer?.(meta);
      }),
    ];
    this.cleanups.push(() => {
      for (const each of held) each.release();
    });

    if (join.kind === "self" && connection.getState().hello === null) {
      connection.open();
      await waitForHello(connection);
    }

    // The stream is subscribed before the join below, as the bots order them
    if (join.kind === "self") return this.joinSelf(connection, spectator);

    const bootstrap = join.bootstrap();
    if (bootstrap === null) throw new Error("the page has not joined the world yet");
    for (const meta of bootstrap.players) this.opts.onPlayer?.(meta);
    // The snakes the bootstrap holds may be ticks old by now; the first own
    // snapshot places the local snake (GameClientCore.spawnLocal(null))
    return { bounds: bootstrap.bounds };
  }

  /** Bench mode: this socket joins the world, as the bots do. */
  private async joinSelf(connection: QuickdrawConnection, spectator: boolean): Promise<GameJoin> {
    if (spectator) {
      const bootstrap = await callData<WorldBootstrap>(connection, {
        service: "gameService",
        method: "watchWorld",
        input: WORLD,
      });
      for (const meta of bootstrap.players) this.opts.onPlayer?.(meta);
      return { bounds: bootstrap.bounds };
    }
    const bootstrap = await callData<GameBootstrap>(connection, {
      service: "gameService",
      method: "joinGame",
      input: WORLD,
      kind: "mutation",
    });
    for (const meta of bootstrap.players) this.opts.onPlayer?.(meta);
    const own = bootstrap.snaps.find((snap) => snap.id === this.opts.userId);
    return { bounds: bootstrap.bounds, ...(own === undefined ? {} : { own }) };
  }

  /**
   * Holds the world stream, which is subscribed again on every connection. A
   * seed is a keyframe: it names every player and replaces the food held. It
   * carries no send time, and every tick's snapshot does.
   */
  private holdWorld(wire: GameWire): void {
    const items = new NewItems<PackedWorldItem>(({ b }) => {
      const snapshot = this.decoder.decode(b);
      if (snapshot.t === undefined) wire.keyframe(snapshot);
      else wire.snapshot(snapshot);
    });
    const world = holdStream(
      this.opts.live,
      { contract: gameContract, stream: "world", scope: GLOBAL_WORLD_ID },
      (feed) => {
        items.take(feed.items);
      },
    );
    items.startFresh(world);
    this.world = world;
    this.cleanups.push(() => {
      world.release();
    });
  }

  /** A new seed; resolves once it went to the wire. */
  public async requestKeyframe(): Promise<void> {
    await this.world?.refresh();
  }

  /**
   * Fire and forget: dropped while the connection is down or backed up, and
   * the next message repeats a dropped one's frames.
   */
  public sendInput(frames: GameInput[]): void {
    this.input.send({ frames });
  }

  /** Bench mode respawns itself; in the page the dialog's Respawn runs joinGame again. */
  public respawn(): void {
    if (this.opts.join.kind !== "self" || this.closed) return;
    callData(this.opts.live.connection, {
      service: "gameService",
      method: "respawn",
      input: WORLD,
      kind: "mutation",
    }).catch(() => {
      // a respawn can race the end of the run; the snake stays dead
    });
  }

  public close(): void {
    this.closed = true;
    // The page's socket outlives this client (a party, another route of the
    // app): letting go of the world stream unsubscribes it
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    if (this.opts.join.kind === "self") this.opts.live.connection.close();
  }
}

function waitForHello(connection: QuickdrawConnection): Promise<HelloFrame> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      off();
      reject(new Error("the game server did not say hello"));
    }, CONNECT_TIMEOUT_MS);
    const off = connection.onHello((hello) => {
      clearTimeout(timeout);
      off();
      resolve(hello);
    });
  });
}
