# What is slow, and why

Two levels:

| Level      | When                                           | What you get                                                                                                           |
| ---------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Statistics | Always on (`LOG_LEVEL` at `info`, the default) | One log line a minute for each method that was called: how often, p50, p95 and the size of its replies                 |
| Traces     | When `OTEL_EXPORTER_OTLP_ENDPOINT` is set      | Each call with its database queries, sent to any backend that takes OpenTelemetry's OTLP over HTTP (Jaeger, Tempo ...) |

Start with the question you have:

## Which method is slow?

`quickdraw-stats` adds the lines of any log up into one table. Run it from the
root of the repository:

```bash
# Local: keep the log of the dev server, then read it
bun run dev | tee dev.log
bun run --cwd apps/api quickdraw-stats < dev.log

# Cloud Run: the last day, of every instance
gcloud logging read 'resource.labels.service_name="quickdraw-chat-api" jsonPayload.category="quickdraw.stats"' \
  --freshness=1d --format=json | bun run --cwd apps/api quickdraw-stats

# pm2: all that its log files still hold
cat ~/.pm2/logs/quickdraw-chat-dev-api-out*.log | bun run --cwd apps/api quickdraw-stats
```

```
Calls                       count  p50 ms  p95 ms  p99 ms  slowest ms  size p95  total s
messageService.postMessage  8,410    4.18    11.6    17.2        54.9    81.4 B       43
chatService.getChatMembers  1,204     5.6    24.1    61.0         212   1.05 KB       11
```

- The lines come once a minute, and once more when the server stops. A log of
  the first minute has none.
- Look at `total s` first: a fast method called often can cost more than a
  slow one called twice.
- A large `size p95` is slow on the client even when the server is fast.
- A row marked `*` may lack minutes: more methods were called in a minute than
  get a line of their own. The note under the table says which
  `callStats: { top }` helps (`server` in `apps/api/src/app.ts`, 200 without a word).

## Why was this one call slow?

A call over 1 second logs a warning that names the stage it was in longest:

```
chatService.getChatMembers ok in 1240 ms (handler 1190 ms)
```

```bash
grep '"category":"quickdraw.call"' dev.log                          # local
gcloud logging read 'resource.labels.service_name="quickdraw-chat-api" jsonPayload.category="quickdraw.call" severity>=WARNING' --freshness=1d   # Cloud Run
grep -h '"category":"quickdraw.call"' ~/.pm2/logs/quickdraw-chat-dev-api-out*.log   # pm2
```

| Stage               | Look at                                                                       |
| ------------------- | ----------------------------------------------------------------------------- |
| `queue`             | the caller's other calls: too many at once                                    |
| `access`            | the service's row policy, and the indexes of the columns it reads             |
| `handler`           | the method's own code and its queries: next section                           |
| `input` or `output` | the size of what is sent or answered                                          |
| any, for all calls  | a `quickdraw.stall` warning at the same time: something held the whole server |

`LOG_LEVEL=debug` logs every call this way, not just the slow ones.

## Which query is slow?

That takes a trace. Traces are off until you set the endpoint.

```bash
# Local: Jaeger, then the dev server with the endpoint set
docker compose --profile traces up -d traces
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 bun run dev
```

Use the app, wait 5 seconds, and open <http://localhost:16686>. The service is
`quickdraw-starter`, the name in `apps/api/src/app.ts`. A call is one line, and its queries are the
`prisma:client:db_query` lines inside it, each with its SQL.

- **From a log line to its trace:** a call's line has `trace_id` and
  `trace_sampled`. With `trace_sampled: true`, search for the id. With `false`,
  the call was not picked, and there is no trace.
- **Cloud Run and pm2:** set `OTEL_EXPORTER_OTLP_ENDPOINT` to your backend, in
  `apps/api/env.cloudrun.yaml`, or in `.env.prod` or `.env.dev`. A backend that wants a key
  takes it in `OTEL_EXPORTER_OTLP_HEADERS`, which is a secret: keep it in
  Secret Manager, not in the file.
- **How many:** `OTEL_TRACES_SAMPLER_ARG` is the share of calls to trace, from
  0 to 1. Without it, all of them in development and a tenth elsewhere.
- **Cloud Run sends late:** traces leave in the background, and an instance
  whose CPU is paused between requests sends them with the next one.
- Queries outside a call (the sign-in routes, the hourly clean-ups) are traces
  of their own.

The backend is no part of the start: when nothing answers there, the API runs
as usual, logs one warning and drops the traces. A wrong ratio, or an endpoint
that is no URL, stops the start with a message.

### What leaves with a trace

Method names, times, sizes, outcomes, and SQL with `$1` in the place of every
value. No input, no message text, no email address, no token and no cookie.
The read of a live list carries its scope: the id of a chat, or for a user's
own list the user's id. Two things in your own code can change that:

- values written into the text of a raw query (`$queryRawUnsafe`): use
  `$queryRaw`, which sends them apart;
- attributes you add to a span yourself.

## Why do live updates arrive late?

The live updates of a write leave after its reply, one batch at a time for the
whole server. So one slow batch holds up everybody's. The third table of
`quickdraw-stats`, "Live updates", has both times:

- **`wait p95 ms` is high:** the batches waited for others. Look for the row
  with the high `p95 ms`: that writer is the cause.
- **`p95 ms` is high:** this writer's own batch is slow. It changes many rows,
  or many people watch them.

A batch over 1 second logs a warning too: search for `quickdraw.flush` instead
of `quickdraw.call` in the commands above.
