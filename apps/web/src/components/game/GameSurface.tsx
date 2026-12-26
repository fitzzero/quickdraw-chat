"use client";

import * as React from "react";
import { Box } from "@mui/material";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { QuickdrawError, type ErrorCode } from "@fitzzero/quickdraw-core";
import { useJoin, useQuickdraw, type UseJoinResult } from "@fitzzero/quickdraw-core/client";
import {
  GLOBAL_WORLD_ID,
  GLOBAL_WORLD_SLUG,
  type GameDeathEvent,
  type HighScoreEntry,
  type WorldBootstrap,
} from "@project/shared";
import { GameCanvas, type GameLoadState, type GamePartyMode } from "../../game";
import { GameLoading } from "./GameLoading";
import { GameHud } from "./GameHud";
import { GameChatOverlay } from "./GameChatOverlay";
import { qd } from "../../lib/quickdraw";
import { useErrorText } from "../../hooks/useErrorText";
import { PreGameDialog, type PreGameDialogProps } from "./PreGameDialog";
import { useParty, type PartySession, type PartyState } from "./useParty";

/** Survives the socket cycle (AuthGate remounts the page) and full reloads. */
const PENDING_START_KEY = "game:pendingStart";
const RETURN_TO_KEY = "returnTo";

interface GameSurfaceProps {
  /** Offer the signed-out guest flow (off inside the Discord Activity). */
  guestFlow: boolean;
  /** Guest session endpoint (absolute or proxy-relative). */
  guestAuthUrl?: string;
  /**
   * A party's host lags its own user's links to its players' median one-way
   * trip (`?fairLink=off` on /game turns it off, for A/B play). Default on.
   */
  fairLink?: boolean;
}

const GET_WORLD_PAYLOAD = { slug: GLOBAL_WORLD_SLUG };
const WORLD_PAYLOAD = { worldId: GLOBAL_WORLD_ID };
const TOP_SCORES_PAYLOAD = { worldId: GLOBAL_WORLD_ID, limit: 5 };

/**
 * The full game surface: the game canvas + every DOM overlay (loading,
 * pre-game dialog, HUD, chat). Shared by /game and the Discord Activity
 * shell.
 *
 * The dialog is the template's showcase: the world is drawn by the page's
 * own game client (apps/web/src/game: the shared netcode core under a
 * PixiJS renderer) on this component's socket, which `useJoin` puts in the
 * world's room (watchWorld: spectate), while Start/Respawn are an ordinary
 * quickdraw method call (joinGame, joined again on every connection) — the
 * client notices the spawn in the next snapshot. Web components and the
 * game client drive one shared, ACL'd game state through the same typed API.
 *
 * A party (host mode) is the same surface over another world: the dialog
 * hosts one (this page then runs its world, usePartyHost) or joins one by
 * its code, and the same client plays it over the host's link (its feeds
 * through PartyWire, on this socket).
 */
export function GameSurface({
  guestFlow,
  guestAuthUrl,
  fairLink = true,
}: GameSurfaceProps): React.ReactElement {
  const session = useGameSession(guestFlow, guestAuthUrl, fairLink);
  const partyCode = session.party.party?.code ?? null;

  return (
    <Box sx={{ position: "relative", flex: 1, minHeight: 0, overflow: "hidden" }}>
      {session.bootCanvas ? (
        <>
          {/* Keyed by user and world: a guest session starts the client over
              as the new user, and a party is another world to play in */}
          <GameCanvas
            key={session.canvasKey}
            bootstrap={session.bootstrap}
            party={session.partyMode}
            onStateChange={session.setLoadState}
          />
          {/* Behind an open dialog the overlay is a backdrop only: the
              dialog's Start shows the load */}
          <GameLoading state={session.loadState} behindDialog={session.dialog !== null} />
        </>
      ) : (
        <Box sx={{ position: "absolute", inset: 0, bgcolor: "#14171e" }} />
      )}

      {session.showHud && (
        <GameHud
          party={
            session.party.party === null
              ? undefined
              : {
                  leaderboard: session.party.leaderboard,
                  role: session.party.party.role,
                  onLeave: session.party.leave,
                }
          }
        />
      )}
      {session.chatId !== null && session.chatId !== "" && (
        <GameChatOverlay chatId={session.chatId} {...(partyCode === null ? {} : { partyCode })} />
      )}
      {session.dialog}
    </Box>
  );
}

/** The server's world, as a run's world: a party's is its world id. */
const WORLD_KEY = "world";

/** The world the client draws from: the page's watchWorld join, or nothing in a party (its host sends the world). */
function worldBootstrapOf(
  inParty: boolean,
  joined: WorldBootstrap | undefined,
): WorldBootstrap | null {
  return inParty ? null : (joined ?? null);
}

/** The party for the client: its world, and whether its feeds may subscribe (a host's page serves first). */
function partyModeOf(party: PartyState | null, serving: boolean): GamePartyMode | null {
  return party === null ? null : { worldId: party.worldId, ready: serving };
}

/** A run: the world the user asked to play in, and their last death there. */
interface Run {
  readonly world: string;
  readonly death: GameDeathEvent | null;
}

/** The world the page shows (a party's, or the server's), and the run there. */
function runOf(
  run: Run | null,
  partyWorldId: string | null,
): { worldKey: string; playing: boolean; death: GameDeathEvent | null } {
  const worldKey = partyWorldId ?? WORLD_KEY;
  const playing = run?.world === worldKey;
  return { worldKey, playing, death: playing ? (run?.death ?? null) : null };
}

interface GameSession {
  loadState: GameLoadState;
  setLoadState: (state: GameLoadState) => void;
  /** The world the page's watchWorld join answered; the game client draws from here (null in a party). */
  bootstrap: WorldBootstrap | null;
  /** The party the page is in, for the client: its world, and whether its feeds may subscribe. */
  partyMode: GamePartyMode | null;
  bootCanvas: boolean;
  canvasKey: string;
  showHud: boolean;
  chatId: string | null;
  dialog: React.ReactElement | null;
  party: PartySession;
}

/**
 * The game client's load, for the canvas of one key. A new key mounts a new
 * client: its load starts over in the same render, so the old world's
 * "ready" never opens the new one's Start.
 */
function useLoadState(canvasKey: string): {
  loadState: GameLoadState;
  setLoadState: (state: GameLoadState) => void;
  ready: boolean;
} {
  const [loadState, setLoadState] = React.useState<GameLoadState>(INITIAL_LOAD);
  const [loadKey, setLoadKey] = React.useState(canvasKey);
  if (loadKey !== canvasKey) {
    setLoadKey(canvasKey);
    setLoadState(INITIAL_LOAD);
  }
  return { loadState, setLoadState, ready: loadKey === canvasKey && loadState.phase === "ready" };
}

const INITIAL_LOAD: GameLoadState = { phase: "loading", progress: null };

// oxlint-disable-next-line max-lines-per-function -- one cohesive state machine
function useGameSession(
  guestFlow: boolean,
  guestAuthUrl: string | undefined,
  fairLink: boolean,
): GameSession {
  const router = useRouter();
  const t = useTranslations("GameDialog");
  const errorText = useErrorText();
  const { userId, connection } = useQuickdraw();

  // The world the user asked to play in (Start, or a start that outlived the
  // guest socket cycle or a reload) and their last death there
  const [run, setRun] = React.useState<Run | null>(null);
  const [creatingGuest, setCreatingGuest] = React.useState(false);
  const [guestError, setGuestError] = React.useState<string | undefined>(undefined);

  // Guests get the client only once their session exists (the canvas is
  // keyed by user, so the game starts over as them) — bootCanvas below
  // keys on userId.
  const needsGuest = guestFlow && !isSignedIn(userId);

  // A party the page hosts or joined: its own world, deaths and leaderboard
  const partySession = useParty({
    onDeath: (event) => {
      setDeath(event);
    },
    fairLink,
  });
  const party = partySession.party;
  const inParty = party !== null;
  const partyWorldId = party?.worldId ?? null;
  // A party is another world: its dialog starts again at Start, in the
  // render that enters or leaves it (no join of one world runs for another)
  const { worldKey, playing, death } = runOf(run, partyWorldId);
  const canvasKey = `${userId ?? "spectator"}:${worldKey}`;
  const { loadState, setLoadState, ready } = useLoadState(canvasKey);
  const setPlaying = (): void => {
    setRun({ world: worldKey, death: null });
  };
  function setDeath(event: GameDeathEvent | null): void {
    setRun((current) => (current?.world === worldKey ? { ...current, death: event } : current));
  }

  const { data: world } = qd.gameService.getWorld.useQuery(GET_WORLD_PAYLOAD);

  // Personal best, and the all-time top runs shown inside the dialog
  // (public — works signed-out too); both watch the game's service topic
  // narrowed to the scores (`watch: { service: ["gameScore"] }`), so a
  // stored score reads them again
  const { data: myBest } = qd.gameService.getMyBest.useQuery(WORLD_PAYLOAD, {
    enabled: isSignedIn(userId),
  });
  const { data: topScores } = qd.gameService.getHighScores.useQuery(TOP_SCORES_PAYLOAD);

  // This page's socket in the world's room, on every connection (a new
  // socket is in no room until a call joins it): the world's events reach
  // the page (deaths here, the leaderboard in the HUD), and its bootstrap
  // (the bounds, the players' names) is the game client's. watchWorld is
  // public, so signed-out visitors spectate too. Not in a party: its host
  // sends the party's
  const watch = useJoin(qd.gameService.watchWorld, WORLD_PAYLOAD, { enabled: !inParty });

  const { playJoin, hasJoined, joinError } = usePlayer({
    alive: playing && death === null && userId !== null,
    playing,
    worldId: partyWorldId,
  });

  // Death detection: the same reliable world events the game client hears
  // (a party's come from its host, useParty)
  qd.gameService.death.useEvent((event) => {
    if (event.id === userId && !inParty) setDeath(event);
  });

  // The guest socket cycle doesn't remount this component (public route), so
  // clear the in-flight guest flag once the new session lands
  React.useEffect(() => {
    if (isSignedIn(userId)) setCreatingGuest(false);
  }, [userId]);

  // Resume after the guest socket cycle (the canvas is keyed by user and
  // reboots with the new cookie) or a mid-game reload
  React.useEffect(() => {
    if (!ready || !isSignedIn(userId) || hasJoined) return;
    const pending = sessionStorage.getItem(PENDING_START_KEY);
    if (pending === null || pending === "") return;
    sessionStorage.removeItem(PENDING_START_KEY);
    setRun({ world: WORLD_KEY, death: null });
  }, [ready, userId, hasJoined]);

  const handleStart = (guestName?: string): void => {
    if (needsGuest && guestName !== undefined && guestName !== "") {
      void createGuestAndReconnect(guestName);
      return;
    }
    if (joinError === null) setPlaying();
    else playJoin.retry();
  };

  async function createGuestAndReconnect(name: string): Promise<void> {
    if (guestAuthUrl === undefined || guestAuthUrl === "") return;
    setCreatingGuest(true);
    setGuestError(undefined);
    const refusal = await createGuestSession(guestAuthUrl, name);
    if (refusal !== null) {
      // the name is all there is to refuse
      setGuestError(refusal.code === "VALIDATION" ? t("guestNameRefused") : errorText(refusal));
      setCreatingGuest(false);
      return;
    }
    // The new session cookie only applies to a fresh handshake; the resume
    // flag carries the "start the game" intent across the socket cycle (and
    // the canvas's reboot as the new user)
    sessionStorage.setItem(PENDING_START_KEY, "1");
    // A fresh handshake carries the new cookie
    connection.close();
    connection.open();
  }

  const handleLogin = (): void => {
    sessionStorage.setItem(RETURN_TO_KEY, "/game");
    router.push("/auth/login");
  };

  const dialog = buildDialog({
    hasJoined,
    death,
    userId,
    bestLength: myBest?.bestLength,
    topScores,
    ready,
    needsGuest,
    guestError,
    // no guests: the Discord Activity
    hideScoresLink: !guestFlow,
    starting: creatingGuest || playJoin.status === "joining",
    joinError: joinError === null ? undefined : errorText(joinError),
    loadError: loadState.phase === "error" ? loadState.message : undefined,
    party: partySession,
    // the join runs again: joinGame spawns the dead player's snake
    onRespawn: () => {
      setDeath(null);
    },
    onStart: handleStart,
    onLogin: handleLogin,
  });

  return {
    loadState,
    setLoadState,
    bootstrap: worldBootstrapOf(inParty, watch.data),
    partyMode: partyModeOf(party, partySession.serving),
    // Guest surfaces boot straight into anonymous spectate; authed surfaces
    // (Discord Activity) wait for their token auth
    bootCanvas: guestFlow || isSignedIn(userId),
    canvasKey,
    showHud: ready,
    chatId: ready && isSignedIn(userId) ? chatOf(party, world?.chatId) : null,
    dialog,
    party: partySession,
  };
}

interface Player {
  /** The join that spawns the player: joinGame, or a party's playParty. */
  playJoin: UseJoinResult<unknown>;
  /** The player's snake was asked for (the dialog closes). */
  hasJoined: boolean;
  /** Why the current socket's join was refused; null otherwise. */
  joinError: QuickdrawError | null;
}

/**
 * The player: joinGame over this socket once the user plays, and again on
 * every connection while they are alive (a socket blip, or a new world
 * after a server restart), which anchors the player in the world's room.
 * Not while the death dialog is open: joinGame spawns a dead player's
 * snake, which is what Respawn lets it do. In a party (`worldId`),
 * playParty instead: the server tells the party's host, which spawns the
 * snake, again after a death.
 */
function usePlayer({
  alive,
  playing,
  worldId,
}: {
  alive: boolean;
  playing: boolean;
  worldId: string | null;
}): Player {
  const world = useJoin(qd.gameService.joinGame, WORLD_PAYLOAD, {
    enabled: alive && worldId === null,
    onJoined: focusCanvas,
  });
  const party = useJoin(
    qd.gameService.playParty,
    { worldId: worldId ?? "" },
    { enabled: alive && worldId !== null, onJoined: focusCanvas },
  );
  const playJoin = worldId === null ? world : party;
  return {
    playJoin,
    // an earlier answer may be another world's: it counts once the user plays
    hasJoined: playing && playJoin.data !== undefined,
    // A refused join stands until the next connection: the dialog says why,
    // and its button runs the call again at once on this socket (`retry`)
    joinError: playJoin.status === "error" ? playJoin.error : null,
  };
}

/** The hello named a user (an empty id names nobody). */
function isSignedIn(userId: string | null): boolean {
  return userId !== null && userId !== "";
}

/**
 * The chat the overlay shows: a party's (hostParty and joinParty put the
 * user in it), or the world's (watchWorld does, on the page's spectate
 * join, so it works while the pre-game dialog shows).
 */
function chatOf(party: PartyState | null, worldChatId: string | null | undefined): string | null {
  return (party === null ? worldChatId : party.chatId) ?? null;
}

interface DialogInputs {
  hasJoined: boolean;
  death: GameDeathEvent | null;
  userId: string | null;
  bestLength: number | undefined;
  topScores: HighScoreEntry[] | undefined;
  ready: boolean;
  needsGuest: boolean;
  /** Why the last guest was not made, for people. */
  guestError: string | undefined;
  hideScoresLink: boolean;
  starting: boolean;
  /** Why the current socket's join was refused, for people. */
  joinError: string | undefined;
  /** Why the world failed to load: the overlay behind the dialog shows no text. */
  loadError: string | undefined;
  /** The page's party, and its actions (signed-in players only). */
  party: PartySession;
  onRespawn: () => void;
  onStart: (guestName?: string) => void;
  onLogin: () => void;
}

function buildDialog(inputs: DialogInputs): React.ReactElement | null {
  // Before the first join, after a death, and while a join stands refused
  // (a respawn's, or a reconnect's after the user played)
  if (inputs.hasJoined && inputs.death === null && inputs.joinError === undefined) return null;
  const dead = inputs.death !== null;
  const { party } = inputs.party;
  // hosting and joining need a signed-in socket (guests sign in first)
  const partyActions =
    inputs.userId === null
      ? {}
      : {
          onHostParty: inputs.party.host,
          onJoinParty: inputs.party.join,
          onLeaveParty: inputs.party.leave,
        };
  return (
    <PreGameDialog
      {...partyActions}
      {...(party === null ? {} : { party: { code: party.code, role: party.role } })}
      partyBusy={inputs.party.busy}
      {...(inputs.party.error === undefined ? {} : { partyError: inputs.party.error })}
      {...(inputs.party.ended === null ? {} : { partyEnded: inputs.party.ended })}
      mode={dead ? "dead" : "start"}
      lastRunLength={inputs.death?.len}
      killedBy={killedByOf(inputs.death)}
      bestLength={isSignedIn(inputs.userId) ? (inputs.bestLength ?? 0) : undefined}
      topScores={inputs.topScores ?? []}
      canStart={inputs.needsGuest ? true : inputs.ready}
      starting={inputs.starting}
      needsGuest={inputs.needsGuest}
      guestError={inputs.guestError}
      hideScoresLink={inputs.hideScoresLink}
      joinError={inputs.joinError}
      loadError={inputs.loadError}
      onStart={dead ? inputs.onRespawn : inputs.onStart}
      onLogin={inputs.onLogin}
    />
  );
}

/** What ended the run, for the dialog: the snake the death names, and what of it the head met. */
function killedByOf(death: GameDeathEvent | null): PreGameDialogProps["killedBy"] {
  return death?.by === undefined ? undefined : { name: death.by.name, contact: death.contact };
}

function focusCanvas(): void {
  document.getElementById("game-canvas")?.focus();
}

/** What the guest sign-in's refusals mean, by their HTTP status. */
const GUEST_REFUSALS: Readonly<Partial<Record<number, ErrorCode>>> = {
  422: "VALIDATION",
  429: "RATE_LIMITED",
};

/** Signs in as a new guest; answers why not, or `null` once it did. */
async function createGuestSession(url: string, name: string): Promise<QuickdrawError | null> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name }),
    });
    if (response.ok) return null;
    return new QuickdrawError(GUEST_REFUSALS[response.status] ?? "INTERNAL", "No guest was made");
  } catch {
    return new QuickdrawError("INTERNAL", "The guest sign-in could not be reached");
  }
}
