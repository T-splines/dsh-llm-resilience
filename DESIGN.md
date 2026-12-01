# Design

## 1. Status

`0.5.0` is the first public release. The adapter, per-target retry, fallback chain,
persistent breaker, half-open probing, global deadline/attempt cap, session observability,
multi-process state file, background probing and the settings chain editor are implemented
and tested. Tool **execution** retries remain out of scope because the host does not expose
a safe replay hook (see §8).

`targets: []` (or all targets `enabled: false`) leaves the synthetic route registered but
dormant. Invalid configuration fails at load time; it never silently no-ops.

## 2. Goals and non-goals

### Goals

- Configure retry count, initial delay, multiplier, cap and jitter per provider/target.
- One fallback chain, with an **independent** retry budget per target. Switching targets
  restarts backoff from that target's initial delay.
- Independent circuit breaker per target: lock after N consecutive failures, probe once
  when the lock expires, restore only after a real success.
- Retry broken model-generated tool calls (`MALFORMED_RESPONSE`, invalid tool JSON); do not
  retry tool execution by default.
- A settings page that edits the chain and shows the retry schedule.
- Preserve the original failure: when every target fails, throw the last real failure; do
  not fabricate success.

### Non-goals

- Not a replacement for `@deepseek-ai/dsh-llm-retry`, which still owns step-level retries.
- No retry of side-effecting tool execution (bash, file writes, network calls).
- No modification of the DSH core; the integration point is a provider wrapper.
- No infinite retry: a global deadline and attempt cap are mandatory.
- Do not disguise membership expiry or quota exhaustion as transient faults.

## 3. Why a provider wrapper

DSH's `RequestErrorAction` has only `{ kind: 'retry' }`; it cannot switch provider/model.
Changing provider/model inside the `agent/request` waterfall would violate the "route is
fixed when the step is prepared" contract. The only clean plugin-level seam is a provider
adapter: register a synthetic route and resolve the real target inside `stream()`.

## 4. Architecture

```
agent loop / compaction / other callers
        │  provider = "fallback", model = "auto"
        ▼
dsh-llm registry
        ▼
dsh-llm-resilience adapter (wrapper)
        │
        ├─ target 0: primary-gateway/your-model    (retry budget + breaker)
        ├─ target 1: backup-provider/your-model    (retry budget + breaker)
        └─ target 2: local/your-model              (retry budget + breaker)
```

- The wrapper implements `LlmAdapter`; `stream(options)` calls
  `ctx.llm.stream({ ...options, provider, model })` per target.
- The wrapper's own outer `providerRetryPolicy` keeps only the codes needed for "failure
  after content was delivered" (`SERVER` / `TRANSPORT` / `MALFORMED_RESPONSE`, etc.) and a
  small step-replay budget. `FALLBACK_EXHAUSTED` and `ALL_TARGETS_LOCKED` are deliberately
  not in that list, so the whole chain is not replayed blindly.
- Breaker state is keyed by `provider + model`, not by provider alone.
- Configuration lives in the profile patch; runtime state lives in `stateFile` (default
  `$DSH_HOME/storages/llm-resilience/state.json`), written atomically.

## 5. Request flow

```
attempts = planAttempts(targets, breaker, now)
if every target is open/probing: throw ALL_TARGETS_LOCKED (with lockedUntil per target)

for attempt of attempts (chain order):
  if state == open: skip
  if state == half-open:
      if !breaker.beginProbe(key): skip
      probe = small chat (maxTokens=256, timeoutMs)
      if probe fails: breaker.probeFailed(key); continue to next target
      # A successful probe does not close the breaker immediately:
      # the real request must succeed before recordSuccess().
  for retry = 0..target.maxRetries:
      effort = map_effort(session.reasoningEffort, target.reasoningEffort, target.info)
      stream = ctx.llm.stream({ ...options, provider, model, [effort] })
      try:
          yield chunks (text/reasoning immediately; tool-call buffered until block-end)
          if finish is success: breaker.recordSuccess(key); return
          failure = finish.failure
      catch error:
          failure = error.failure ?? { code: 'UNKNOWN', message: error.message }
      action = classifyFailure(failure, codeActions)
      if action == 'retry' and retry < target.maxRetries:
          await delay(schedule[retry]); continue
      if action == 'fail':
          do not record a breaker failure; throw the original failure
      # action == 'fallback' or retries exhausted
      breaker.recordFailure(key); break  // next target
throw the last failure
```

### Reasoning effort

The host validates `reasoningEffort` against the synthetic model's metadata **before** the
adapter sees the request. Advertising the intersection of target capabilities therefore
turns one target without thinking metadata into a hard `UNSUPPORTED_REASONING_EFFORT` for
the whole chain (reported on 0.5.8, still present in 0.5.10). The synthetic model always advertises the seven standard
levels plus any provider-specific levels found on targets; `defaultEffort` is deliberately
omitted so an unspecified selection keeps each target's own default.

At dispatch, each target gets one of:

1. the exact requested level, when it declares that id;
2. the nearest declared level on a 0–100 scale (off 0, minimal 10, low 25, medium 50,
   high 75, xhigh 90, max 100), ties going to the higher level;
3. the target's highest rankable level, then `defaultEffort` and its first level, when the
   requested name is unknown;
4. no `reasoningEffort` at all, when the target declares no reasoning capability; this also
   emits a one-time warning pointing at the missing `reasoningEfforts` declaration.

A target-level `reasoningEffort` overrides the session value; `auto` (default) follows it.
If an upstream still rejects the effort (stale capability metadata), the adapter parses the
levels named in the error, retries the nearest one, then retries once without the parameter.
Only then does the failure count against the target. Mappings and omissions are written as
`plugin:llm-fallback` records with `kind: "effort"`.

### Streaming invariants

- Switch targets inside a request **only before yielding visible content**.
- Text/reasoning deltas are forwarded immediately.
- Tool-call block-start/delta chunks are buffered until `block-end`. A malformed tool call
  (no `block-end`) can therefore be dropped and retried safely.
- After visible content has been delivered, rethrow the original failure and let the host's
  step-level retry replay the step.
- Replay continuation uses `sessionId + request fingerprint` (message count + last
  role/id). On replay, the plan starts at the next target and **rotates**:
  `[...attempts.slice(next), ...attempts.slice(0, next)]`. The hint only changes order; it
  never deletes a target. If the failed target is the chain tail, retry it in place.

## 6. Error classification

Default table (see `lib/policy.js`; override with `codeActions`):

| Error | Action | Why |
|:--|:--|:--|
| `SERVER` + membership/entitlement/quota/billing/credit/plan | fallback | deterministic account state |
| `SERVER` / `TIMEOUT` / `TRANSPORT` / `RATE_LIMIT` / `EMPTY_RESPONSE` / `STREAM_CLOSED` | retry | transient |
| `MALFORMED_RESPONSE` | retry | broken model output; retrying the request is safe |
| `AUTH` / `INVALID_CREDENTIAL` / `MISSING_CREDENTIAL` | fallback | another provider may work |
| `QUOTA` / `ACCOUNT_QUOTA` | fallback | switch provider/quota |
| `NO_ADAPTER` / `UNKNOWN_MODEL` / `MODEL_NOT_FOUND` | fallback | target unavailable |
| `ABORTED` / `CANCELLED` | fail | caller cancelled |
| `INVALID_REQUEST`/`PI_AI_ERROR`/`UNKNOWN` + an upstream-wrapper marker (`upstream_error`, `upstream_timeout`, `bad_gateway`, `gateway_error`) | fallback | the gateway wrapped its own upstream failure in a 400; the request body is fine and another target succeeds |
| `UNSUPPORTED_OPTION` / `INVALID_REQUEST` / `UNSUPPORTED_CONTENT` | fail | request itself is invalid |
| `IMAGE_OFFLOAD_REQUIRED` | fail (rethrow) | host image-offload recovery |
| `CONTEXT_WINDOW_EXCEEDED` | fail (rethrow) | host compaction recovery |
| unknown | fallback | the last target still throws the original failure |

`IMAGE_OFFLOAD_REQUIRED` and `CONTEXT_WINDOW_EXCEEDED` cannot be overridden: they are part
of DSH's request-level recovery protocol and carry metadata the host needs.

Wrapper detection is deliberately narrowed to the codes pi-ai derives from the status-code
text (`INVALID_REQUEST`, `PI_AI_ERROR`, `UNKNOWN`) and requires one of the wrapper markers
in the message. Rationale: pi-ai maps any message containing `400` to `INVALID_REQUEST`;
gateways routinely use 400 for their own upstream failure (OpenDesign Go: `400
{"code":"upstream_error"}`), and the identical payload succeeds on the next target. Genuine
request errors (invalid tool schema, oversized payload) carry no such marker and still
`fail`. Explicit `codeActions` overrides are applied before this rule and still win.

## 7. Backoff and global budget

```
delay(attempt) = min(initialDelayMs * multiplier^(attempt-1), maxDelayMs)
actualDelay    = min(round(delay * (1 - jitter + 2*jitter*random)), maxDelayMs)
```

- `multiplier` defaults to 2 and accepts values such as 1.5.
- Each target has its own `maxRetries` / `initialDelayMs` / `multiplier` / `maxDelayMs` /
  `jitterRatio`.
- `limits.maxTotalMs` (default 600000) is a deadline: each wait is clipped to the remaining
  time, and the deadline is checked again after the wait.
- `limits.maxAttempts` (default 50) caps the number of upstream requests.
- Exhaustion throws `DEADLINE_EXCEEDED` / `ATTEMPT_LIMIT` with the attempt count, elapsed
  time and last real failure.

Do not give entitlement/quota 500s a large retry budget: they should fall back on the first
failure.

## 8. Tool calls

Two different things must not be conflated:

1. **Broken model output** (`MALFORMED_RESPONSE`, invalid tool JSON, concatenated tool-call
   arguments): this is an LLM request failure, not a tool execution failure. Because tool-call
   chunks are buffered until `block-end`, the host has not seen anything when the stream is
   malformed; the buffer can be dropped and the LLM request retried. Controlled by
   `toolCalls.retryMalformed` (default `true`).
2. **Tool execution failure** (bash non-zero exit, file write failure, network failure): it
   may have side effects and is not retried automatically. In DSH, a bash non-zero exit is a
   successful tool result carrying `[exit code: N]`; the model decides what to do.

Cordis 4.1's `tools/execute` waterfall calls `next()` once; calling it again throws
`next() called multiple times`. The plugin therefore does not ship a `retryExecution` switch.
Automatically replaying a tool body requires a retry hook in the DSH core/executor.

## 9. Circuit breaker and state file

State machine per `provider + model`:

```
closed --(failureThreshold consecutive failures)--> open
open --(now >= lockedUntil)--> half-open
half-open --(beginProbe wins + probe succeeds)--> closed on next real success
half-open --(probe fails conclusively)--> open for another lockMs
half-open --(probe is inconclusive)--> closed; real traffic decides
```

- Open/probing targets are skipped; half-open targets require the single probe slot.
- `enabled: false` targets are filtered before validation and planning; they keep their
  configuration but do not participate in the chain.
- The probe is a small chat request (`maxTokens: 256`, short prompt, `timeoutMs`). Do not
  use `/v1/models` as a health check: a gateway can fail `/models` because of entitlement
  while chat is fine, or vice versa.
- **A minimal probe cannot judge a target.** Measured in stream mode: `max_tokens: 1` and
  `16` return `finish_reason=length` with no content; `64` is the first value that
  reliably produces content (non-streaming DeepSeek needs ~256). So the default is 256 —
  a probe that always returns empty would report `EMPTY_RESPONSE` forever. Even so, a
  probe can fail for reasons that describe the *probe*, not the target
  (`EMPTY_RESPONSE`, `INVALID_REQUEST` from providers that reject degenerate requests).
  Treating those as failure means the recovery check can *never* succeed, and a perfectly
  healthy provider stays locked until someone deletes the state file.
  `isConclusiveProbeFailure()` (policy.js) makes them *inconclusive*:
  `breaker.probeInconclusive()` drops the lock and hands the decision back to real
  traffic, keeping the failure counter at its threshold so the very next real failure
  re-locks. Gateway-wrapped upstream faults stay conclusive: real requests hit them too.
  The probe runs on every lock expiry, so keep it small — but not so small that
  reasoning models spend the whole budget thinking.
- `breaker.probe.background: true` makes the current request skip a half-open target and
  probes in the background; the next request uses the result.
- `stateFile` persistence uses `stateFile.lock` + read-merge-write (temp file + rename).
  Merge rules: later lock / more consecutive failures / more lock count wins. A successful
  clear writes a tombstone; older locks cannot be resurrected. Keys this process has never
  seen are not deleted.
- When every target is open/probing, throw `ALL_TARGETS_LOCKED` with each `lockedUntil`.

## 10. Security invariants

- Never switch targets after visible content has been yielded.
- Never auto-retry side-effecting tool execution.
- A target's provider must not equal the wrapper route (no recursion); validated at load.
- Never write API keys or passwords to configuration or logs; `stateFile` stores only
  counters and timestamps.
- Tests use a temporary `DSH_HOME` and temporary ports. Do not restart a live profile as
  part of the test suite.
- Multi-process merge only adds/updates; only a timestamped tombstone can clear a lock.
- When all targets fail, throw the last real failure; never fabricate success or swallow
  errors.
- Before falling back, check the target's capabilities (context window, modalities,
  reasoning effort); `resolveModel` takes the minimum context window and the intersection of
  modalities/effort ranges. Incompatible requests are not silently attempted.

## 11. Tests and verification

Unit tests (`node --test`, 117 cases) cover:

- nominal backoff (2x / 1.5x / cap), jitter bounds, per-target reset;
- classification: entitlement 500 → fallback, transient → retry, invalid → fail, overrides;
- chain validation: empty, duplicate, self-reference, invalid numbers;
- breaker threshold/lock/half-open/probe mutex/success recovery/lock extension/snapshot;
- adapter execution: first success does not touch the second target; transient retries use
  the target's curve; exhausted retries move to the next target and reset backoff;
- fallback on entitlement 500 without spending the retry budget;
- failure after text delivery rethrows the original code and does not switch targets;
- tool-call buffering: malformed calls are retried, complete calls are not duplicated;
- step replay: same fingerprint starts at the next target, rotates to cover the whole chain,
  and retries the tail in place; a different fingerprint discards the hint;
- breaker persistence across processes, including sub-threshold counts, tombstones and
  concurrent writes;
- global deadline/attempt caps, background probing, runtime snapshots and session records;
- reasoning effort: rank/alias mapping, nearest/tie-up/unknown fallbacks, omission when the
  target has no metadata, target overrides, and runtime retry after a rejection;
- settings-client pure functions: field round-trips, unit switching (minutes ↔ ms), retry
  schedule parity with the host, effort-option synthesis, validation and catalogue checks;
- replay envelope wrap/unwrap, including the legacy `dsh-llm-fallback` kind.

End-to-end runs live in `e2e/` and are executed by `e2e/run.sh` — a real `dsh` is
started against two fake OpenAI-compatible servers, in an isolated `DSH_HOME`, with the
published package installed rather than the working tree. Each assertion checks *who was
called and how*, not merely that no error surfaced (a green run with no traffic proves
nothing — 2026-11-25).

Implemented today (`e2e/run.sh --list`):

- `baseline` — both targets healthy: target 1 answers, target 2 is never contacted;
- `upstream400` — target 1 answers `400 {"code":"upstream_error"}` (the real gateway
  shape) → falls back instead of failing the turn;
- `genuine400` — a real request error → fails fast, target 2 is not contacted;
- `transient500` — retries exhaust, then falls back;
- `effort-map` — the session selects `max`, target 1 declares only `low`/`high`: the host
  must let the request into the chain and the target must receive `high`;
- `effort-omit` — target 1 fails over to target 2, which has no thinking metadata: `max`
  must not reject the chain, and target 2 must receive no effort parameter;
- `breaker` — four rounds: threshold trips and writes `stateFile` → a second process
  skips the locked target → lock expires and a *background probe* fires (no tools, single
  message, budget not 1) while the turn still uses target 2 → the next turn uses target 1
  again and `entries` is empty.

Plus `probe-refail` (a failed probe re-locks rather than letting the target back in),
`drop` (content delivered, then the stream dies: the host replays the step and the user
sees exactly one copy) and `drop-mid-tool` (a tool call is cut off mid-arguments: the
host never sees the half-built call, because tool-call chunks are held until block-end).

Still to add (each is a known gap, not a claim):

- settings card round-trip in a temporary web profile — needs a browser, so it belongs to
  a separate harness.

`0.5.5` fails 2 of its then-10 scenarios, and `0.5.10` passes all 10 but fails both new
effort scenarios with the exact user-reported error
(`provider "fallback" model "auto" does not support reasoning effort "max"`). `0.6.0`
passes all 12. That comparison is the acceptance rule for every new scenario: **if it
cannot go red on the old version, it is not testing anything.**

### Settings page in a real browser (`npm run test:ui`)

The settings card is CSS, and its bugs are box-model bugs: a `display:block` section whose
`gap` never applied, `<input>` left as `content-box` so `width:100%` overflowed its grid
cell by 22px, a switch whose off-state track was the same colour as the card, a kit rule
pointing at a `--dsw-*` token that does not exist in DSH 0.2.2. None of that is visible to
`node --test`. `scripts/ui-host.sh` boots an isolated `DSH_HOME` with the working tree
linked in and three fake providers; `scripts/ui-shot.mjs` opens the page in Playwright for
each of `zh-CN` / `en-US` × light / dark — **theme is switched through the real path**
(account menu → Settings → General → Appearance) and asserted via `data-ds-theme-source`
— and fails on any console error, any horizontal overflow, a switch that is not 36×20, or
any `var(--…)` in `client.js` that does not resolve on the card. The first cell also
replays a real edit: add → blocked by validation → discard → disable a target → rename →
save → reload → value persists → restore. `0.6.1` fails it on overflow and on the missing
token; `0.6.2` passes all four cells and a 1024px-wide window.

## 12. Known limitations and open questions

1. **Wrapper vs core patch.** The wrapper is verified on an isolated DSH. Nested
   `ctx.llm.stream()` passes through the `llm/stream` waterfall again; the session-title
   WeakSet does not mistake the wrapped object for an agent-loop request, and
   `session-checkpoint-policy` flushes once more (harmless). The core is not modified.
2. **Partial output.** Once visible content is delivered, the plugin relies on step replay
   plus target continuation rather than buffering the whole stream. Buffering would remove
   in-request fallback after the first token but delay the first token; it is not the default.
3. **Model catalogue.** The synthetic route exposes one model, `auto`. `resolveModel` takes
   the minimum context window and modality intersection, but the **union** of reasoning
   levels: the host validates effort before dispatch, so the union is what keeps a
   non-thinking target from rejecting the chain. Per-target mapping happens in the
   adapter. The settings page shows the real model for each target.
4. **All targets locked.** `ALL_TARGETS_LOCKED` is thrown; the plugin does not force one
   last request into a locked provider. Whether to allow a "last resort even if locked"
   target is an open question.
5. **Tool execution retry.** Blocked by cordis `next()` single-call semantics; requires a
   core/executor hook.
6. **Replay envelope identity.** The envelope kind changed with the package rename in 0.5.0;
   the unwrapper accepts the legacy kind so in-flight sessions from the private development
   line keep working. Public users start on the new kind.
