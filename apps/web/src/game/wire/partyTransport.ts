/**
 * A party's wire for the web client (host mode): the party's world comes
 * from the hosting player's browser over a peer link, not from the server.
 * The page's `useParty` hosts or joins the party on the page's socket; this
 * transport holds the host-served feeds on that socket's live data
 * (`useQuickdraw().live`), without a React hook, over the link the client
 * opens to the room's host: `partyWorld` (raw WorldSnapshots, every player
 * named inline; its seed a keyframe, asked again with `refresh()`),
 * `partyEvents` (joins, leaves, deaths, the leaderboard, in order) and
 * `partyInput` back on the link's `fast`. The core reads them through the
 * same GameWire the server's world uses. A keyframe is told by its shape:
 * the host's loop stamps a send time on every tick's snapshot (`t`), and a
 * seed is the sim's keyframe, which carries none.
 */

import {
  channelOf,
  holdStream,
  type LiveChannel,
  type LiveData,
  type StreamHolding,
} from "@fitzzero/quickdraw-core/client/core";
import type {
  GameInput,
  GameInputs,
  GameJoin,
  GamePlayerMeta,
  GameTransport,
  GameWire,
  PartyEvent,
  WorldSnapshot,
} from "@project/shared";
import { gameContract, partyRoom } from "@project/shared";
import { NewItems } from "./newItems";

export interface PartyTransportOptions {
  /** The page's live data (`useQuickdraw().live`), whose socket is in the party's room. */
  live: LiveData;
  worldId: string;
  /** The party's bounds (PARTY_TUNABLES over the defaults; joinParty answers the same). */
  bounds: { w: number; h: number };
  /** A player's name and hue: the seed's `joined` for every player, then each later join. */
  onPlayer?: (meta: GamePlayerMeta) => void;
  /** A feed was refused (no host serves the room, or it refused this user). */
  onError?: (error: Error) => void;
}

/** The party's two feeds while they are held. */
interface PartyFeeds {
  readonly world: StreamHolding<WorldSnapshot>;
  readonly events: StreamHolding<PartyEvent>;
}

export class PartyTransport implements GameTransport {
  /** A party's snapshots name every player inline. */
  public readonly needsKeyframe = false;
  private wire: GameWire | null = null;
  private ready = false;
  private feeds: PartyFeeds | null = null;
  private readonly input: LiveChannel<GameInputs>;

  constructor(private readonly opts: PartyTransportOptions) {
    this.input = channelOf(opts.live, { contract: gameContract, channel: "partyInput" });
  }

  /** The page joined the party already; one host for the party's life, so one `follow`. */
  public start(wire: GameWire): Promise<GameJoin> {
    this.letGo();
    this.wire = wire;
    wire.follow(partyRoom(this.opts.worldId));
    this.hold();
    return Promise.resolve({ bounds: this.opts.bounds });
  }

  /** Whether the feeds may subscribe: a host's own page serves the party first. */
  public setReady(ready: boolean): void {
    this.ready = ready;
    if (ready) this.hold();
    else this.letGo();
  }

  /** Holds the feeds, once the client runs and the party is served. */
  private hold(): void {
    const { wire } = this;
    if (wire === null || !this.ready || this.feeds !== null) return;
    const { live, worldId } = this.opts;
    // A seed is a keyframe: the world now, all the food in one entry
    const snapshots = new NewItems<WorldSnapshot>((snapshot) => {
      if (snapshot.t === undefined) wire.keyframe(snapshot);
      else wire.snapshot(snapshot);
    });
    const world = holdStream(
      live,
      { contract: gameContract, stream: "partyWorld", scope: worldId },
      ({ items, error }) => {
        snapshots.take(items);
        this.refused(error);
      },
    );
    snapshots.startFresh(world);
    // The page's useParty holds this feed too, so what it shows already is
    // news here: its seed names every player
    const news = new NewItems<PartyEvent>((event) => {
      this.event(wire, event);
    });
    const events = holdStream(
      live,
      { contract: gameContract, stream: "partyEvents", scope: worldId },
      ({ items, error }) => {
        news.take(items);
        this.refused(error);
      },
    );
    this.feeds = { world, events };
  }

  private letGo(): void {
    this.feeds?.world.release();
    this.feeds?.events.release();
    this.feeds = null;
  }

  private refused(error: Error | null): void {
    if (error !== null) this.opts.onError?.(error);
  }

  /** An item of the events feed: what the world's events are to the server's world. */
  private event(wire: GameWire, event: PartyEvent): void {
    if (event.kind === "joined") {
      this.opts.onPlayer?.({ id: event.id, name: event.name, hue: event.hue });
    } else if (event.kind === "left") {
      wire.left(event.id);
    } else if (event.kind === "death") {
      wire.death({
        id: event.id,
        len: event.len,
        ...(event.by === undefined ? {} : { by: event.by }),
        ...(event.contact === undefined ? {} : { contact: event.contact }),
      });
    }
    // the leaderboard is the HUD's (useParty reads it)
  }

  /** Dropped while the feeds aren't held, and while no link to the host is open. */
  public sendInput(frames: GameInput[]): void {
    if (this.feeds !== null) this.input.send({ frames });
  }

  /** A new seed from the host; resolves once it went to the wire. */
  public async requestKeyframe(): Promise<void> {
    await this.feeds?.world.refresh();
  }

  /** The page's dialog respawns through playParty (the host spawns on the server's word). */
  public respawn(): void {
    // nothing: the server, not the transport, tells the host to spawn
  }

  public close(): void {
    this.letGo();
    this.wire = null;
  }
}
