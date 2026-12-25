# Netcode R&D — Hypothesis Backlog

> Entries written before PR #70 (2026-10-25) name the GDScript files of the
> Godot client it deleted (`game.gd`, `remote_snake.gd`, `local_snake.gd`,
> `snapshot_decoder.gd`). The same netcode is
> `packages/shared/src/game/client/` (`world-clock.ts`, `interpolation.ts`,
> `prediction.ts`, `food.ts`) and `packages/shared/src/game/snapshotDecoder.ts`,
> which the page and the bots both run; `LEDGER.md`'s preface maps each file.

Prioritized by suspected impact on the observed rubberbanding/jitter between
real devices. Each entry names the change, where it lives, what scorecard
movement would confirm it, and its wire-format impact. Work top-down; the
loop (`/netcode-rd`) picks the first hypothesis not yet in the LEDGER.

## 1. Global world clock (shared tick estimator) — SHIPPED

Resolved 2026-08-01 and recorded KEPT in `LEDGER.md`. Kept here for the
record; do not pick it up again.

Every `RemoteSnake` used to keep its own `_tick_est`, nudged 5% per render
frame toward its freshest snapshot, so two remotes on one screen could render
at slightly different world times and the nudge factor was frame-rate
dependent. Every snake now reads one shared clock
(`remote_snake.gd` calls `Game.render_tick()`), using the frame-rate
independent form `est += (target − est) * (1 − exp(−dt/τ))` with τ=0.3s.

- Result: `jerkRms` 1293→1129 (−12.7%) on fps-varying-3p; other scenarios
  sub-floor. See the 2026-08-01 LEDGER entry.

## 2. Snapshot send-timestamp + offset estimation — SHIPPED

Resolved 2026-08-01 and recorded KEPT in `LEDGER.md` (the entry "H2+H3b:
Send-timestamp clock sync + graceful stall recovery"). Kept here for the
record; do not pick it up again.

`WorldSnapshot` used to carry only `tick`, so the client's estimator could
not tell a snapshot the network delayed from a server tick that drifted.
Each snapshot now carries its send time (`t`, which `GameLoop` stamps as it
emits), and the world clock anchors on the minimum of arrival minus send
time over the last 4 s and runs on the client's own clock between
snapshots, so arrival jitter no longer moves the render timeline. It
shipped in the bots and, the same day, in the Godot client's GDScript (the
LEDGER's "Iteration 3"), which PR #70 deleted: the clock is now
`world-clock.ts` in `packages/shared/src/game/client/`, under the
`GameClientCore` the web page and the bench bots both run.

- Result: `remoteVsRemotePx` p95 −91…−99% on all five scenarios (bursty-3p
  12.65→1.06 px), `jerkRms` −19…−42%, `renderLatencyMs` −12…−15%. See the
  2026-08-01 LEDGER entry.

## 3. Adaptive interpolation delay — SHIPPED

Resolved 2026-10-23 (the netcode pack's G3) and recorded KEPT in
`LEDGER.md`. Kept here for the record; do not pick it up again.

Its rule was replaced on 2026-12-24: the wait now covers 98% of the last
20 s of snapshots, by each one's own delay, 12 to 175 ms. See that LEDGER
entry. What follows is the rule of October.

`INTERP_DELAY_TICKS := 2.5` was fixed, which wasted ~50ms of perceived
delay on clean links. Each client now renders as far behind as its own
arrivals need (`PlaybackDelay`): mean + 3σ of the time between them (about
the last 10 s) plus a frame, clamped to 1.5–6 ticks, reached by running the
render clock 5% fast or slow, at most 2 ticks past the newest snapshot.

- Result: remotes render 40–50 ms sooner on clean and mildly jittery
  links (`renderLatencyMs` −15…−35%), jitter-heavy-3p holds, and
  bursty-3p's stalled clients render further behind so their buffers stop
  running dry. `jerkRms` −10…−60%, teleports 0. The accepted cost: clients
  on unequal or jittery links render one snake at different moments
  (`remoteVsRemotePx` p50 up to 17 px on bursty-3p), and `shapeErrorPx`
  rises 1–2 px where the delay follows the link. See the 2026-10-23 LEDGER
  entry.

## 4. Velocity-aware (Hermite) interpolation

Remotes lerp positions and IGNORE the `dx,dy` velocity already on the wire.
Linear segments turn 40Hz samples (20Hz until 2026-12-24) of a curving
snake into a polyline —
visible direction popping at segment boundaries.

- Change: cubic Hermite between bracketing snaps using `dir × speed` as
  tangents (speed from boost flag + tunables).
- Confirm: `shapeErrorPx` ↓, `jerkRms` ↓ at unchanged `renderLatencyMs`.
  Since 2026-12-24 the bench can judge it: `remotes.*.jerkRms` measures the
  other snakes alone, away from the moments they change speed.
- Wire: none.

## 4b. Server-coordinated uniform interpolation delay — CLOSED

Closed 2026-10-23 untested: the user chose per-client delays (2026-10-22),
accepting cross-client divergence on unequal links for a lower delay on
good ones, and #3 shipped them. One delay for the room would hold every
client at its worst link's. Kept here for the record.

Per-client adaptive delay (tried in iteration 2, discarded) desyncs clients
on unequal links. The server sees per-socket backpressure/drop rates and
could broadcast a single recommended delay for the room (slow-moving, e.g.
p95 of observed client jitter envelopes) — adaptivity without breaking
cross-client alignment. Only worth testing on mixed-link scenarios.

## 5. Input redundancy — SHIPPED

Resolved 2026-10-23 (the netcode pack's G1) and recorded KEPT in
`LEDGER.md`. Kept here for the record; do not pick it up again.

Each input frame used to be sent once and applied latest-wins, so a late
frame stretched the previous intent over extra ticks and clumped frames
collapsed into one step: reconciliation corrected about one movement step.
Each message now carries the last four frames (`{ frames }`), the server
steps one frame a tick from a per-snake queue (`InputQueue`), and a tick
without a frame coasts and stands in for the late frame.

- Result: `correctionPx` p95 at most 0.8 px on every client, from 9–16 px;
  `jerkRms` −17…−43% where it moved. See the 2026-10-23 LEDGER entry, with
  the dead ends.
- Amended 2026-10-24: the queue's "owed" coast (a stood-in frame that came
  alone was stepped anyway, a later frame skipped to pay for it) moved the
  ack and the steps apart by one each way, about once a second for a
  player on the tick boundary, which the live game showed as a surge and a
  stall; p95 hid it. Every coast now stands in, and a late frame steers
  the next tick instead of stepping. See the 2026-10-24 LEDGER entry and
  the must-be-zero `stepAckMismatchPerMin`.

## 6. Correction tuning sweep

`CORRECTION_HALF_LIFE := 0.08` and `HARD_SNAP_DIST := 64` are guesses. A
parameter matrix (half-life 0.05–0.3s, snap 32–128px) may find a smoother
operating point, especially interacting with #3.

- Pure Tier-1 sweep via a scenario/CLI knob; no wire change. Promote only
  with Tier-2 confirmation (feel is the ultimate judge here).
- Confirm: `correctionPx` p95 and `jerkRms` ↓ without `predictionErrorPx` ↑.

## 7. Snapshot delta/binary encoding — SHIPPED

Resolved 2026-10-23 (the netcode pack's G4) and recorded KEPT in
`LEDGER.md`. Kept here for the record; do not pick it up again.

The full player array went every tick as JSON: about 110 B a player.
Each snapshot is now packed (`game/snapshotCodec.ts`): 23 B a player, a
player named by an index into the stream's id table, base64 in the stream
item (`{ b }`), since the Godot client of the time read text frames only.
Every client left decodes bytes, so a binary attachment that saves the
base64's third is open: #7b.

## 7b. Binary stream items

The packed snapshot travels as base64 in the stream item (`{ b }`, #7), a
third larger than its bytes. At 40 ticks a second there are twice as many
messages as at 20, so that third costs twice as much. Nothing needs the
text any more: the page's
transport (`wire/pageTransport.ts`), the bots' (`socket-transport.ts`) and
`bench:play`'s report hand `SnapshotDecoder.decode` the item's `b` as it
arrives, and the decoder takes a `Uint8Array` as well as a base64 string.
Send the packed snapshot as a Socket.IO binary attachment instead.

- Change: the `world` stream item carries the encoder's bytes
  (`PackedWorldItem.b` and the contract's item schema), never base64; the
  loop counts `snapshotBytes` as their `byteLength`
  (`JSON.stringify(item).length` would count a byte array's JSON).
  quickdraw's Socket.IO parser is JSON-only by default (an emit with binary
  throws), so every server the game runs in (the API, the test app, the
  bench) takes `createServer({ binary: true })`, and every client
  connection `binary: true` (the page's provider, the bots'). A browser
  receives the attachment as an `ArrayBuffer` (wrap it in a `Uint8Array`),
  Node as a `Buffer`. `bench:play`'s page hooks (`probe-live.ts`) parse
  text frames only, and must take the binary event (`451-`, then the
  attachment's message).
- Confirm: `server.snapshotBytes` about 25 % down and nothing else moving
  (`server.tickDurMs` included: the stock parser searches every packet
  for binary, the JSON-only one does not). Then count the bytes on the
  wire, which `snapshotBytes` does not see: Socket.IO sends the attachment
  as a second WebSocket message and leaves a placeholder of about 30 B in
  the first, so a 3-player world (about 115 B of bytes a snapshot, 160 B as
  JSON) saves only a few bytes a frame, and the gain grows with the world.
  `bun run check:web` proves the page decodes it.
- Wire: the stream item's shape, and each `qd:stream` frame as two
  WebSocket messages. The JSON-only parser also measures each socket
  reply's size (a call's `bytes`, which `expectBudget` reads): check the
  budgets after the switch.

## 8. Lag compensation (server-side rewind)

Collisions resolve at present-tick positions; high-ping players die to
things they never saw. Fairness feature, not smoothness — needs server
world-state history ring buffer. Last.

## 8b. Lag compensation without rewind: latency-dilated action timing

For any action with a windup and a recovery (a cast, a charge, a dash with
a startup), the server shortens the actor's windup by that player's one-way
latency (ack RTT / 2, capped at 200 ms) and lengthens the recovery by the
same amount. The action lands when the actor expected it to, the total
animation keeps its length, so other clients see the normal animation and
the actor gains no tempo. No world-state history, no re-simulation of other
players: one subtraction when the action starts. Source: Project B (studied
2026-10-22) applies dil = min(0.2, ping / 1000). Not applicable to the snake
world today (direction and boost have no windup); applies the day a fork
adds abilities. Measure with ownVsRemotePx around the action and a new
actionLandedLateMs (the actor's expected landing tick against the server's).

## 9. A fair link with the players' jitter — SHIPPED

A party's fair link lags the host's own user's links by the players' median
one-way trip, with no jitter (`settleFairLink`, `setLag({ ms })`). The host's
own user then plays the others back about 20 ms sooner than its players do
(`party-3p-lossy`: 135 ms against 155–160 ms), since a jitter-free link needs
a smaller playback buffer. Lag its links with the players' median jitter
too (`setLag({ ms, jitter })`, the jitter from each link's clock), so its
playback delay matches theirs. Measure with `party-3p-lossy`: the host's
own user's renderLatencyMs against the players', and remoteVsRemotePx p95
(8.4 px, against 3.0 px when the host's own user has a player's link).

Shipped 2026-12-02 (LEDGER.md): the host's links get `jitter` three times
the players' median clock jitter (a clock's jitter is a round trip's mean
deviation, and two uniform waits of 0 to j stray j / 3), with the mean
kept at the median one-way trip; each player is measured on its
`partyInput` link. The host's renderLatencyMs toward the others moved
135 → 140 ms, not to the players' 155–160: most of the players' buffer is
the 5% snapshot loss of their links, not their jitter (#9b).

## 9b. A fair link with the players' loss — CLOSED

Closed 2026-12-24 untested: the wait no longer grows with lost snapshots
(LEDGER.md). In `party-3p-lossy` the host now sees the others 5 ms later
than its players do (70 ms against 65), where it was 20 ms earlier. Kept
here for the record; the rest describes the old rule.

After #9 the host's own user still plays the others back 15–20 ms sooner
than its players (`party-3p-lossy`: 140 ms against 155–160 ms). A player's
playback delay covers mean + 3σ of the gaps between snapshots, and a lost
snapshot (5% of `fast` there) is a 100 ms gap: about 11 ms of σ, against
6 ms for 15 ms of jitter. Lag the host's links with the players' loss too
(`setLag({ loss })`, measured from the gaps in each player's input seqs,
since a link's clock does not see loss). The host's input then loses
frames as its players' do (the redundancy covers them) and its snapshots
gap as theirs do. Measure as #9; the trade is the host's own smoothness
(gapRate 0 → 5%).

## 10. Remotes at the present: dead reckoning to the world clock — MEASURED

Since 2026-12-24 there is little left to win on a steady link: the default
is within 10 ms of the present (60 ms late against 50 at a 100 ms round
trip). The rest of this entry was written at 20 ticks a second.

Remote snakes render on the playback timeline, 1.5–6 ticks behind the world
clock's estimate (#3), while the local snake is predicted ahead of the
server by the round trip: on the player's screen a remote head sits 2–5
movement steps (20–45 px) from where the server has it relative to the
player's own, and a cut-off the player sees by less than that never happens
on the server. Snakes move at a constant speed with a bounded turn, so dead
reckoning from the newest snapshot to the estimate is accurate until the
snake turns.

- Change: `RemotesMode` in `packages/shared/src/game/client/interpolation.ts`
  (`playback` | `present`); the core's `remotes` option picks the tick each
  interpolator renders at: the render timeline, or `WorldClock.estimateTick()`
  (the newest snapshot extrapolated along its heading at its speed for the
  extrapolation budget, held past it). Every snapshot then re-bases the
  reckoning, so the interpolator folds the difference a snapshot's arrival
  makes at the last rendered tick into its glide (both modes: a late
  snapshot replacing an extrapolation on playback glides too). The page
  takes `?remotes=playback|present`; the bots `BotSpec.remotes` and
  `bench:netcode --remotes <mode>`.
- Confirm: `fidelity.renderLatencyMs` for remotes ↓ (toward the one-way
  trip), `divergence.ownVsRemotePx` p95 ↓ (toward the prediction error),
  `remoteVsRemotePx` converging; the costs: `smoothness.jerkRms` ↑ (a glide
  per snapshot) and `fidelity.shapeErrorPx` ↑ (the overshoot on turns),
  `teleportsPerMin` 0.
- Wire: none.
- Verdict: `playback` stays the default, `present` behind the flag; the
  LEDGER entry "Remotes at the present: dead reckoning to the world clock"
  (2026-10-25) has the numbers and the follow-ups.

## 11. Redo the step that stood in for a late input frame

A tick without an input frame coasts, and the coast stands in for the late
frame (#5): the frame then only steers the next tick, and the client
corrects its change of intent. On a link with 15 ms of wobble 6% of the
ticks have no frame of their own.

- Change: when a late frame arrives before the next tick, redo the step that
  stood in for it, with the frame's own intent. Mark the snapshot, so that
  the client doesn't correct twice.
- Confirm: `correctionPx` ↓ on the jittery links (`mixed-3p`'s bot-b,
  `jitter-heavy-3p`), with `stepAckMismatchPerMin` 0.
- Wire: a mark in the snapshot.

## 12. Let the client foresee its own meals

The client knows where the food is and where its head will be, but it waits
for the server to say that its snake ate. A snake that eats with the boost
held at the minimum length speeds up on the server first, and the client's
jumps 17 to 25 px a round trip later. That is most of the large corrections
left: 62 of 67 at 50 ms one way with 5 ms of wobble, 90 of 110 at 75 ms
with 8 (simulated).

- Change: the prediction (`prediction.ts`) eats the food its head reaches
  and grows by it, and takes it back when the server disagrees.
- Confirm: `smoothness.stepCorrectionsPerMin` → about 0 on the bots that
  wander. It depends on a bot's path, so count over several scenarios.
- Wire: none.

## 13. Handle the snapshots that waited for a hung page after its late frame

When a page hangs, the snapshots that waited are handled before the page's
late frame. An answer from the server moves the count of the client's steps
ahead, and the late frame then counts the same steps again. That costs about
12 px of correction per hang. Handled after the frame, it is about 2
(simulated, hangs of 125 to 250 ms).

- Change: the client handles the waiting snapshots after its late frame.
- Open: the page of a hidden tab gets no frames, and has to catch up with
  the server in one go when it's shown again.
- Confirm: in a simulation or a unit test. The headless bench's players
  never hang.
- Wire: none.

## 14. Don't let a stall that no wait can hide make the wait longer

The wait covers 98% of the last 20 s of snapshots, and after a stall longer
than the longest wait it grows although it can't hide such a stall. After
one silence of 0.6 to 3.5 s the others are drawn 191 ms late for 10 to 20 s,
where the old rule was back near 100. On a link that stalls for 400 ms every
10 s they are 231 ms late (196 before), and with 1 s every 20 s it is 323
(277 before). All simulated.

- Change: `playback-delay.ts` doesn't count snapshots later than
  `PLAYBACK_MAX_MS`. In the simulation the two links then read 144 and
  252 ms, at about one more rough frame a second in the first case.
- Confirm: needs a scenario with such stalls. `bursty-3p` stalls for 250 ms;
  its `remotes.*.lagMs` and `jerkRms` must hold.
- Wire: none.
