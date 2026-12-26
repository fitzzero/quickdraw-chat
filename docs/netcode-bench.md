# Netcode Benchmark Harness

A two-tier, repeatable benchmark for the game's netcode: it quantifies
desync, smoothness, and packet health under simulated latency so netcode
changes can be judged by scorecards instead of eyeballs. Built for the
netcode R&D loop (`.claude/skills/netcode-rd`), useful for any perf work.

## Quick start

```bash
bun run bench:netcode                          # baseline-3p-100ms, 1 run
bun run bench:netcode -- --scenario control-0ms --duration 15
bun run bench:netcode -- --all --runs 3        # full sweep, median-of-3 (~45 min)
bun run bench:netcode -- --all --runs 3 --remotes present --label remotes-present   # the remotes at the present (A/B)
bun run bench:compare bench-baselines/baseline-3p-100ms.json bench-results/baseline-3p-100ms/<card>.json
bun run bench:web                              # the browser tier on a desk: three scenarios, both GPU backends, judged per display rate
bun run bench:web -- --scenario baseline-3p-100ms --gpu webgl --runs 3   # median-of-3 on one backend, judged on the aggregate
bun run bench:play -- --url https://quickdraw-dev.techtree.gg/game   # a guest session on a deployed instance, after a deploy
```

Scorecards land in `bench-results/<scenario>/` (gitignored). Reference
baselines live in `bench-baselines/` (committed — regenerate deliberately
when a netcode improvement lands on `dev`).

## Architecture

**Tier 1 (headless, the R&D workhorse)** — one Node process runs:

- the real API server (integration-test bootstrap: PGlite, the app's own
  sign-in with development credentials, the game service's own
  `onRoomLeave`) with the game loop RUNNING;
- a ground-truth recorder on `GameLoop.onTick` — exact authoritative
  positions, tick duration, snapshot bytes per tick;
- a seeded TCP latency proxy per bot (`packages/bench/src/proxy.ts`) — base
  delay + jitter per direction. "Loss" is modeled honestly for TCP as
  `stall` (paused reads: the snapshots wait in the socket buffers and
  arrive as a burst on release). The server drops a volatile frame for a
  socket only while 64 wait on its connection, which no stall here
  reaches, so `packet.gapRate` stays 0 in the server scenarios;
- bot clients (`apps/api/src/bench/bot/`) speaking the production wire,
  quickdraw protocol v5, as the web client does: `qd:stream:sub` of
  the `world` stream, then `joinGame`/`watchWorld` (`qd:call`, which puts the
  socket in the world's room), input as `qd:ch` (volatile, never answered),
  snapshots as `qd:stream` frames and deaths as `qd:event` — and running the
  shared package's client netcode (`packages/shared/src/game/client/`:
  `GameClientCore` over `prediction.ts`, `interpolation.ts`,
  `world-clock.ts` and `food.ts`), the one the web page's client runs. Bots
  render at ~60Hz and record every rendered frame.

Everything shares one machine clock, so cross-client comparisons are exact.

**Tier 2 (real browsers, the truth lane)** — Playwright drives Chromium
running the real web app's game client (`apps/web/src/game`: the shared
netcode core under a PixiJS renderer) with `?bench=1&gpu=webgl|webgpu`; the
client streams rendered positions, FPS, input sends, corrections (each with
the ack of the own snapshot it reconciled against), the page's long tasks
and the renderer's draw calls, geometry builds and main-thread work per
frame to the page (`window.QuickdrawBench`), the same latency proxy sits in
front of each browser, and the same scorecard comes out (`apps/bench-web`,
`bun run bench:web`). The runner pairs each send with the first own
snapshot whose ack covers it, as the bots do (`ackInputs` in
`packages/bench/src/acks.ts`), so a browser card has `packet.inputAckRttMs`
too. The card's own block: `tier2.frameTimeMs` (the tails, p95 and p99,
are the headline: a stall of 200 ms every fifteen seconds leaves the mean
and the fps untouched and is the whole bug), `tier2.longTasksPerMin`,
`tier2.geometryBuildsPerMin` and `tier2.pausesPerMin` (all three must be 0:
a long task is a main-thread stall the player felt, a geometry build within
the window is per-frame geometry, the renderer rule broken, and a pause is
a second without a frame, which the frame times leave out),
`tier2.drawCalls`, `tier2.frameWorkMs` (each half second's p99 of the main
thread's work per frame: the display caps the frame gap, the work says how
much of each frame the loop used; reported, not gated) and
`tier2.backend`. `bench:web` runs its default list
(`baseline-3p-100ms`, `jitter-heavy-3p` and `render-stress-8p`, the
renderer's load test) on both backends (`--gpu webgl|webgpu|both`, WebGL
the floor: embedded webviews and older mobile land there), `--all` every
scenario the tier runs, `--scenario` one. `--runs N` runs each scenario N
times per backend and aggregates the cards as Tier 1 does; the verdict
reads the aggregate: the frame-time tails' medians, and each count's worst
run, as `bench:compare` judges a must-be-zero metric (one run's long task
fails the card). A Tier-2 number is not a
cross-machine baseline (a 144 Hz desktop and a 60 Hz laptop render
different frames), so each card is judged where it ran against an absolute
acceptance per display rate (`acceptanceFor` in `packages/bench/src/tier2.ts`)
and the run exits 1 on a miss; `bench:compare` still works between two
runs on the same desk (and refuses cards of different tiers). Declare the
display with `--hz 144`: read from the frame time p50 alone, a 144 Hz
display rendering at half rate looks like a 75 Hz one and passes its
limits, so without `--hz` the judge snaps the measured rate to the nearest
common one and says so. The limits follow the display period, which a rAF
loop locked to vsync cannot beat: p95 at most the period plus 15 % (jitter),
p99 at most 1.75 periods (fewer than one frame in a hundred dropped: a
dropped frame is two periods).

| display rate | frame time p95  | frame time p99  | long tasks | geometry builds | pauses     |
| ------------ | --------------- | --------------- | ---------- | --------------- | ---------- |
| 144 Hz       | at most 8.0 ms  | at most 12.2 ms | 0 a minute | 0 a minute      | 0 a minute |
| 120 Hz       | at most 9.6 ms  | at most 14.6 ms | 0 a minute | 0 a minute      | 0 a minute |
| 60 Hz        | at most 19.2 ms | at most 29.2 ms | 0 a minute | 0 a minute      | 0 a minute |

Headed by default (headless SwiftShader's frame pacing is not a display's;
`--headless` is for plumbing checks); `--window-position x,y` puts the
browser on the display meant. A WebGPU run launches Chromium with the
flags Linux still keeps it behind (`--enable-unsafe-webgpu`,
`--enable-features=Vulkan`); where the browser has no WebGPU the page's
renderer falls back to WebGL, the card's `tier2.backend` says so, and the
runner notes it under the verdict: that card gates the backend it ran on.

## Reading a scorecard

| Metric                                                            | Meaning                                                                                                                                        | Healthy shape                                                              |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `divergence.remoteVsRemotePx`                                     | Same entity, same instant, two clients that BOTH see it remotely. The purest desync signal.                                                    | ~0–1px on equal links; unequal ones: speed × the delays' gap (10–20px).    |
| `divergence.ownVsRemotePx`                                        | Owner's predicted-now view vs another client's delayed view.                                                                                   | ≈ (RTT + interp delay) × speed. Dropping it means cutting perceived delay. |
| `perEntity.renderLatencyMs`                                       | Lag that best aligns a client's render with the server track (staleness incl. the intentional interp delay).                                   | ~transport + the playback delay (12–175ms) for remotes; ~0 for the local.  |
| `perEntity.shapeErrorPx`                                          | Residual error after removing that lag — trajectory fidelity. The headline averages (`fidelity.*`) leave each client's own snake out.          | Low single digits. Spikes = warping/snapping.                              |
| `remotes.<client>.lagMs` / `shapeErrorPx.p95`                     | Per client, its own snake left out: the largest `renderLatencyMs` and `shapeErrorPx` p95 of the others.                                        | As above, for the client's own link.                                       |
| `remotes.<client>.turnLagMs` (p50, p95)                           | Per client: how much later than the server it shows another snake turn (0.3 rad or more within 150 ms).                                        | About `lagMs`; what a player reacts to.                                    |
| `remotes.<client>.jerkRms`                                        | Per client: `jerkRms` of the others alone, away from the moments they change speed (a boost would hide the rest). Rounded positions add to it. | 110 (40 at 20 Hz). A stall the wait covers: 105; a longer one: 340 to 630. |
| `predictionErrorPx`                                               | Local snake raw error vs server (lag 0) — prediction accuracy.                                                                                 | < ~15px under 100ms RTT.                                                   |
| `smoothness.teleportsPerMin`                                      | Frame-to-frame displacement beyond any legal speed (deaths masked).                                                                            | 0. Any value is user-visible popping.                                      |
| `smoothness.jerkRms`                                              | RMS frame-to-frame acceleration of rendered motion.                                                                                            | Relative metric — compare across runs, not absolutely.                     |
| `hardSnapsPerMin` / `correctionPx`                                | Reconciliation events on the local snake.                                                                                                      | Rare / small.                                                              |
| `smoothness.stepCorrectionsPerMin`                                | Per client: corrections of 8 px or more (45 ms of motion), a surge or a stall the player sees; the worst client gates.                         | 0 without boost; else a few, most from meals (HYPOTHESES.md #12).          |
| `packet.gapRate`                                                  | Fraction of ticks missed between consecutive snapshot arrivals (tick-numbered, so volatile drops are exactly counted).                         | 0 in the server scenarios; a few % over a party's lossy `fast` link.       |
| `packet.inputAckRttMs`                                            | Input send → first snapshot acking it.                                                                                                         | RTT + up-to-one-tick alignment.                                            |
| `server.tickDurMs` / `effectiveTickRate`                          | Sim cost and loop health.                                                                                                                      | ≪ 25ms / 40Hz.                                                             |
| `server.snapshotBytes`                                            | The stream item's JSON: the packed snapshot, base64 in `{ b }`. On the wire each `qd:stream` frame adds 59 bytes.                              | 23 B a player (31 in base64); add fields consciously.                      |
| `server.inputQueue`                                               | Server's view of client clocks: depth p95, coasted and multi-step tick rates, depth trend, step/ack mismatches a minute.                       | depth 0–1, multi-step < 5%, trend ~0, mismatches 0 (must be; see below).   |
| `foodMismatchAtEnd` / `foodResyncs`                               | Per client: food ids held at the end that differ from the server's at that tick (the worst gates); keyframes asked.                            | 0 / 0. Tier 1 only; check:web checks the page's.                           |
| `tier2.frameTimeMs` (p95, p99)                                    | Tier 2: the time between the page's rendered frames; the tails are the headline, never the mean or the fps.                                    | Within the display rate's acceptance (the table above).                    |
| `tier2.longTasksPerMin` / `geometryBuildsPerMin` / `pausesPerMin` | Tier 2: the pages' main-thread stalls of 50 ms or more, geometry the renderers built within the window, and seconds without a frame, a minute. | 0, 0 and 0 (must be).                                                      |
| `tier2.drawCalls` / `tier2.backend`                               | Tier 2: draw calls per frame where the backend reports them (WebGL), and the GPU API the pages ran on.                                         | Reported, not gated.                                                       |
| `tier2.frameWorkMs`                                               | Tier 2: the main thread's work per frame (the core's step, the draw, the engine's render), each half second's p99, all clients.                | Reported, not gated: well under the display period (6.9 ms at 144 Hz).     |

Aggregated runs (`--runs 3`, on either tier) report element-wise medians plus `runVariance`
(max−min of headline metrics across runs). `bench:compare` treats deltas
inside the noise band as `within-noise` — don't ship a "win" that lives there.

## The real client: `check:web`

The bots run the page's netcode without its page; `bun run check:web` runs
the real thing: two Playwright pages of `/game` (headless Chromium) against
the same bench server, each playing as a guest through the real dialog,
checking a whole session (join, each sees the other move, a death and a
respawn, the leaderboard, each holding the server's food, one that missed a
second of snapshots asking for a keyframe and the other for none, an API
restart with both reconnecting), then a party a Node client hosts (join by
code through the dialog, play over the relay, a death on `partyEvents`, the
host ending it). Before them, a page without script checks the app's first
frame on a phone's screen and a desktop's. The page's probe
(`apps/web/src/game/probe.ts`, under `?probe=1`) records what each client
sees and steers its snake; the runner is
`apps/api/src/bench/web-session.ts`. The web app runs from `apps/web` with
its own dist dir (`NEXT_DIST_DIR=.next-check`), so the check runs beside a
developer's dev server.

## After a deploy: `bench:play`

The bench plays against a bench server; a deploy is judged by playing it.
`bun run bench:play -- --url https://quickdraw-dev.techtree.gg/game`
(`apps/bench-web/src/probe-live.ts`) opens the page in a headed Chromium,
signs in as a guest through the real dialog, plays a human-like wander for
`--seconds` (60), respawning through the dialog when it dies, and measures
from inside the page: the world stream's arrival gaps (p50/p95/p99/max, the
count over 75 ms, the ticks missed) and
the ack deltas of the player's own snake, decoded from the packed stream
with the shared `SnapshotDecoder` (healthy: every delta +1, the odd +2 when
a tick drained two frames; a 0 is a tick that stepped none, a stall; the
stillness between a spawn and the first frame the server steps is not
counted); the
rAF gaps against the display rate's acceptance and the long tasks; the
input send gaps; the renderer's backend, draw calls and geometry builds
from the page's own stats line (`?debug=1`, which the probe adds); and
every socket open or close (the guest sign-in connects again once).
Everything is judged from the first snapshot that holds the player's snake
plus a settle second (the load, the sign-in and the client's remount are not
the deploy's stalls). It exits 1 on a long task, a geometry build after the
first second, an ack delta of 0, or frame-time tails over the display
rate's acceptance (the browser tier's own gate), so it gates a deploy by
hand, and saves the raw samples under `bench-results/play/`. `--gpu
webgl|webgpu` picks the backend, `--hz 144` declares the display's rate
(read from the frames otherwise, with the half-rate blind spot above),
`--window-position x,y` the display, `--name` the guest's name.

The healthy shape on a clean link at 40 ticks a second: arrival gap p99
under 55 ms and none over 75 (a gap is a tick, 25 ms, and the link's
wobble), ticks missed 0, ack deltas all +1 with a handful of +2, the
player's snake in every snapshot, rAF p99 within the display rate's
acceptance, long tasks 0, builds 0 after the first second, two sockets
opened over the session and none closed while playing.

## Scenarios

See `packages/bench/src/scenarios.ts`. `control-0ms` is the harness
self-check: run it after ANY harness change — expect ~0 divergence, 0
teleports, interArrival ≈ 25ms. The others put ~75–150ms RTT with different
jitter shapes (normal wobble, spikes, backpressure stalls, asymmetric peers)
under wandering or deliberately-crossing bots. A spike is an event of the
link, once a second on average, whatever the tick rate. `mixed-3p` puts three unequal
links in one world (a clean ~40ms RTT, a wide wobble, spikes): what each
client's own interpolation delay costs the others (`remoteVsRemotePx`). `drift-fast-client` and
`drift-slow-client` (120 s each) give one bot a tick clock 1% fast or slow
(`BotSpec.clockScale`, which scales only its predictor's clock): the input
queue must hold the fast one's depth (`depthTrend` ~0, no ratchet toward the
cap) and coast the slow one for every frame it misses, refusing the late
frame and steering by it on the next tick.

A coasted tick (`starvedRate`) is cheap: the coast stands in for the late
frame, so the snake still moves once a tick, the ack counts the coast as
that frame, and the frame, when it arrives, steers the next tick instead of
stepping; the client corrects only that frame's change of intent. A client
whose frames land within a render frame (about 17 ms) of the server's tick
coasted often before the clients re-phased (14–28 % of its ticks in a real
browser): the tick's snapshot after a late frame steered, or after the
client numbered past a frame a coast stood in for, says `late`, and a
client that hears it on a fifth of its snapshots (averaged over about a
second) moves its frame clock half a tick earlier, gained over the next
five ticks, at most once per half second (`inputQueue.nudgesPerMin` per
client). Jitter alone stays under that rate while its spread is under
about half a tick, so it does not walk the phase around the tick; on a
link jittery past that, watch `nudgesPerMin` (nudges only move frames
earlier, and only the queue's hold drains a frame a whole tick early).
So `starvedRate` now means jitter, a stall or a slow clock, not a phase:
a few percent on a clean link, and far more with a slow clock, whose frames
drift late again after every nudge (26 % of the slow bot's ticks in
`drift-slow-client`, at 40 ticks a second).
What is never cheap is the ack parting from the steps
(`stepAckMismatchPerMin`): the queue's first version let a coast be "owed"
when the stood-in frame came alone, stepped that frame anyway and skipped a
later one to pay for it, and a player on the tick boundary got a whole-step
correction each way about once a second (the live game on 2026-10-24).
`correctionPx` p95 never saw it, which is why that metric must be zero and
`stepCorrectionsPerMin` counts the corrections a player feels.

`party-3p-lossy` and `party-3p-unfair` are parties (host mode,
`Scenario.party`): no server. A host in process runs the party's world
(`PartyWorld`, the shared sim and loop; its ticks are the ground truth), and
each bot plays over a loopback link to it (core's `createLoopbackPeerLink`):
50 ms each way plus up to 15 ms, 5% of `fast` messages lost, so
`packet.gapRate` measures real loss. The bots and the host exchange the
app's payloads over the ends (`apps/api/src/bench/party.ts`: input and raw
snapshots on `fast`, the party's events and keyframes on `rel`); host
mode's own framing is `check:web`'s to check. The bot
`host` is the host's own user, whose game runs on the host's machine: it
plays over a link no network slows (0 ms, no loss). In `party-3p-lossy`
the harness lags that link as the host's page does, with the page's own
`settleFairLink`: every 5 s (the first at 2.5 s, before the measured
window) by the other players' median one-way trip and jitter, as the
clocks of the links their input arrives on measure them. In `party-3p-unfair` it never does: the advantage the fair
link removes. A party's `server.snapshotBytes` is the raw snapshot's JSON
(its host sends `WorldSnapshot`s), not comparable with the server's
packed items. The scorecard's `party` line (`Scorecard.party`, reported,
not compared; `n/a` for what no client measured) sets the host's own user
against the median of the other players: `inputAckRttMs` p50 and
`predictionErrorPx` p95. A bot's ack time includes the wait for the host's
next tick, which depends on where its input clock steps against the host's
tick grid: bots at different phases differ by up to a tick on equal links.
So every party bot starts its clock 10 ms after a host tick
(`INPUT_PHASE_MS` in `party.ts`), and the party line compares links, not
join times. At 40 ticks a second some of a bot's frames land after the
host's next tick at first, and its frame clock corrects that during the
warm-up. A respawn starts the clock again at the bot's first snapshot,
as in the page, so from then on its link sets the phase. Prediction error (the
own snake against the host's at the same instant) grows with the same trip
and wait: the party's 5% loss adds coasted ticks, not prediction error (the
LEDGER's G6 entry has the A/B).

## Comparing (the keep/discard gate)

```bash
bun run bench:compare <baseline.json> <candidate.json>
```

All headline metrics are lower-is-better. Verdicts: `improved`, `ok` (below
absolute floor), `within-noise` (below measured run spread), `warn` (>5%),
`fail` (>15%, or a metric only the baseline has). Exit code 1 on any `fail` —
CI/loop friendly. Thresholds are
in `packages/bench/src/compare.ts` (`DEFAULT_THRESHOLDS`); pass
`--thresholds file.json` to override. The `remotes.<client>.` metrics are
judged per client (`remotes.*.` in a thresholds file), so one client's bad
link can't hide behind the others. `food.mismatchAtEnd` (the most food any
client ended up differing from the server on) must be 0 in every run
(`MUST_BE_ZERO`, judged on an aggregated card's `runWorst`, each headline
metric's worst run): any other value fails, whatever the baseline and the
noise, and so does a candidate without it once the baseline has it.

`bench-baselines/thresholds/` holds the thresholds a change that moved
metrics on purpose was judged with, each saying what it accepts and
against which baselines: `g3-adaptive-delay.json`, the adaptive delay
against the baselines before it; `g1b-stand-in.json`, the input-queue fix
against `g4-final`; `len-tenths.json`, the float32 length against
`g1b-stand-in`, on another machine; `g1c-phase.json`, the input phase
against `len-tenths`; `remotes-present.json`, the remotes at the present
(`--remotes present`) against `g1c-phase`, the mode's measured trade, and
`remotes-playback.json`, the default mode of the same card against
`g1c-phase`, on another machine.

The baselines are three runs per scenario at 40 ticks a second (label
`forty-ticks`, commit `2f0339e`, 2026-12-24), measured on reaper2. Its tick
times (p95) are about four times those of reaper0, where the baselines
before them came from, so compare `server.tickDurMs` only between runs of
one machine.

## Honest limits

- Wall-clock runs are not bit-deterministic (OS timers, TCP scheduling).
  Seeds fix the sampled delays/behaviors; median-of-3 + `runVariance` handle
  the rest. Compare against the noise band, not raw deltas.
- The proxy cannot reorder or truly drop TCP data; jitter manifests as
  clumping and `stall` as a burst on release (nothing is dropped: the
  server drops a volatile frame only while 64 wait on a connection) —
  which matches what real WebSocket traffic experiences.
- Tier-1 bots run the web client's netcode, not its renderer. The page's
  frame pacing and draw cost only show up in Tier 2, whose numbers are a
  desk's (its display rate, its GPU): judged against the acceptance per
  display rate, never as a cross-machine baseline. The rate itself comes
  from the desk (`--hz`): read from the frames, a display at half rate is
  a slower display, and the judge cannot tell them apart.
- Tier-1 bots stay 200 px off the walls and always send input, and NPCs
  avoid walls too. The pages' players (`apps/bench-web/src/wander.ts`) do
  not, so a fault in drawing a snake that a wall holds shows in `bench:web`
  alone: as the shape error and the jerk of the others in
  `baseline-3p-100ms`, not in the frame times it is judged by.
- The remote interpolator scales by the frame's time, so its convergence
  does not depend on the frame rate. The jerk does (it is taken between two
  frames): compare cards whose `effectiveFps` agree. The bots aim at 60.

## Tests

`bun run --filter @project/bench test` runs the metric unit tests
(`packages/bench/src/metrics/metrics.test.ts`); `bun run test` at the root
includes them.

## Extending

- New scenario: add to `SCENARIOS` (seed, duration, per-bot net profiles,
  behaviors). Keep `npcCount: 0` unless NPC load is the point. A scenario
  for one tier only says so with `tiers` (`render-stress-8p`, the
  renderer's load test, is the browser tier's: the headless sweep skips it
  and it needs no baseline).
- New metric: compute it in `packages/bench/src/metrics/`, add to the
  scorecard type (bump `schemaVersion` if the shape changes), and register
  it in `headlineMetrics()` if it should gate comparisons; one that must be
  0 goes in `MUST_BE_ZERO` (`compare.ts`). The browser tier's own live in
  `metrics/tier2.ts`, headlined only on a card with a Tier-2 block.
- New netcode variant: implement in
  `packages/shared/src/game/client/prediction.ts` / `interpolation.ts` (the
  bots and the web page run them; server changes in
  `packages/shared/src/game/`, the sim and its loop, or
  `apps/api/src/services/game/`), benchmark, and keep winners: there is one
  client, so nothing to port.
