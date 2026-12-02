---
name: netcode-rd
description: Run one iteration of the netcode R&D loop — pick the next hypothesis from docs/netcode-rd/HYPOTHESES.md, implement it on a branch, benchmark it against bench-baselines/, auto-merge winners into netcode/rd, and record the verdict in the ledger. Designed to be repeated via /loop /netcode-rd.
---

# Netcode R&D Loop — one iteration

You are running one iteration of an autonomous netcode improvement loop for
the snake game. The evaluation function is the Tier-1 benchmark harness
(`docs/netcode-bench.md`). Winners auto-merge into the integration branch
`netcode/rd`; the user reviews the accumulated result at the end via a
single PR into `dev` (pull requests target `dev`; `main` deploys).

## Protocol

1. **Orient.** Read `docs/netcode-rd/LEDGER.md` and
   `docs/netcode-rd/HYPOTHESES.md`. Pick the FIRST hypothesis with no ledger
   entry. If all have entries, or the ledger shows 3 consecutive DISCARDED
   entries, STOP the loop (`ScheduleWakeup stop` if running under /loop) and
   summarize findings for the user instead.

2. **Branch.** Ensure `netcode/rd` exists (create it from the current `dev`
   if not). Check out a new branch `netcode/<slug>` off `netcode/rd` in the
   repository's own checkout (locally, or a Conveyor pod's), never in a
   worktree. All work happens there.

3. **Implement** the hypothesis in the Tier-1 netcode first:
   - Client-side ideas → `packages/shared/src/game/client/prediction.ts` /
     `interpolation.ts` / `core.ts` (the bots' shell is
     `apps/api/src/bench/bot/client.ts`).
   - Server/wire ideas → `packages/shared/src/types/game.ts` +
     `packages/shared/src/game/` (the sim, its loop, the codec) +
     `apps/api/src/services/game/` (the runtime and the service) (+ keep
     the bots consuming the new wire).
   - Keep diffs surgical. `bun run check` must stay green; run
     `bun run test:unit` if you touched `services/game` or `packages/shared`
     (and `bun run test:int` when the wire format changed).

4. **Self-check the harness** after any harness-adjacent change:
   `bun run bench:netcode -- --scenario control-0ms --duration 15` — expect
   ~0 divergence and 0 teleports; if not, fix the harness before judging
   netcode.

5. **Benchmark.** On `netcode/<slug>`:
   `bun run bench:netcode -- --scenario baseline-3p-100ms --runs 3` and the
   same for `jitter-heavy-3p` and `encounter-3p-100ms`. Then for each:
   `bun run bench:compare bench-baselines/<scenario>.json bench-results/<scenario>/<newest>.json`

6. **Verdict.**
   - **KEEP** iff every benched scenario PASSES and at least ONE of them
     shows ≥1 `improved` headline metric that is NOT `within-noise` (a
     scenario-specific win — e.g. only under fps variation or jitter — is a
     legitimate KEEP; users hit those conditions). Mind the run-variance
     column — a "win" inside the noise band is a DISCARD (or rerun with
     `--runs 5` if it looks close).
   - Otherwise **DISCARD**.

7. **Record + integrate.**
   - Append a ledger entry (template at the top of LEDGER.md) with the
     actual numbers, on the branch that survives.
   - KEEP: merge `netcode/<slug>` into `netcode/rd` (no-ff), regenerate the
     three baseline scorecards ON `netcode/rd`
     (`bun run bench:netcode -- --scenario <s> --runs 3` × 3, copy the new
     aggregated cards into `bench-baselines/<scenario>.json`), commit, and
     if the change affects client behavior, say so in the ledger entry (the
     web page runs the same `GameClientCore`, so it is in the game at once;
     Tier-2 validation happens in a dedicated pass, not mid-loop).
   - DISCARD: commit only the ledger entry to `netcode/rd`; delete the
     hypothesis branch.

8. **Report.** End the iteration with a short summary: hypothesis, verdict,
   the 3 headline deltas, and what the next iteration will pick up.

## Guardrails

- Never edit `bench-baselines/` except when regenerating after a KEEP merge.
- Never weaken `DEFAULT_THRESHOLDS` or metric definitions to make a
  hypothesis pass; harness changes require a clean `control-0ms` and their
  own commit, clearly separated from netcode changes.
- If the same scenario's `runVariance` exceeds the improvement you're
  chasing, prefer raising `--runs` over declaring victory.
- Wire-format changes reach every client at once (the bots and the web
  page run one `GameClientCore` over the shared codec): change the codec
  and its tests together, and bump `SNAPSHOT_CODEC_VERSION` when the
  layout changes.
- Keep each iteration to ONE hypothesis; spin discovered side-issues into
  new HYPOTHESES.md entries instead of expanding scope.
