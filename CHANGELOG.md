# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.6.11] - 2027-01-01

### Compatible

- **DSH `0.4.0` compatibility (`0.4.0-rc.2`)**:
  - Widened `engines.dsh`, `@deepseek-ai/dsh-llm`, and `@deepseek-ai/dsh-session` peer ranges to `>=0.2.1-0 <0.4.1-0` (covering `0.4.0-rc.2` through `0.4.0` final while capping before `0.4.1-alpha.1`).
- **Verification**: All **165/165** unit tests and **15/15** isolated DSH `0.4.0-rc.2` E2E scenarios (including V4 session cold-read gate: 19 logs, 0 corrupt) pass cleanly.

### 兼容与验证（中文）

- **兼容 DSH `0.4.0`（基于 `0.4.0-rc.2` 实测）**：
  - 将 `engines.dsh` 及 `peerDependencies` 中的 `@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-session` 上限放宽至 `<0.4.1-0`（覆盖 `0.4.0-rc.2` 及 `0.4.0` 正式版，并在未验证的 `0.4.1-alpha.1` 分支前安全截断）。
- **验证**：全部 **165/165** 单元测试与 **15/15** 真实隔离宿主 DSH `0.4.0-rc.2` E2E 场景（含 19 份 V4 会话冷读门禁 0 损坏）全部通过。

## [0.6.10] - 2026-12-24

### Fixed

- **Reactive self-healing for cross-provider tool-call history missing `thinking` / `reasoning_content` blocks (`lib/adapter.js`, `lib/policy.js`)**:
  - When a target rejects cross-provider history before any content is delivered with HTTP 400 (`The content[].thinking in the thinking mode must be passed back to the API` or `Missing reasoning_content field in the assistant message`), `attemptOnce()` now clones only that target's request `messages`, prepends a minimal placeholder `{ type: 'reasoning', text: ' ' }` solely to historical `assistant` turns that have a `tool-call` without a `reasoning` block (stripping any stale `replayState` on patched turns), retries that target once, and logs a `plugin:llm-fallback` (`kind: "history-patch"`, `reason: "missing-thinking"`) session record. Normal requests and other targets remain completely untouched.
  - `classifyFailure()` now classifies unhealed missing-thinking history 400s as `fallback` (`reason: "history-compat"`) instead of terminating the whole chain (`fail`), while keeping genuine request errors and explicit `codeActions` overrides unchanged.
- **Verification**: All **165/165** unit tests and **15/15** isolated DSH `0.3.0-rc.5` E2E scenarios (including V4 session cold-read gate: 19 logs, 0 corrupt) pass cleanly.

### 修复（中文）

- **跨 provider 回退至 DeepSeek 时自动自愈缺失 `thinking` / `reasoning_content` 块的 tool-call 历史（`lib/adapter.js`、`lib/policy.js`）**：
  - 当目标上游在尚未交付内容前因跨 provider 历史缺少 `thinking` / `reasoning_content` 返回 400（如 DeepSeek Messages API 的 `The content[].thinking in the thinking mode must be passed back to the API` 或 Chat Completions API 的 `Missing reasoning_content field in the assistant message`）时，`attemptOnce()` 仅克隆本次发往该 target 的 `messages` 副本，只为「含 `tool-call` 但缺少 `reasoning`」的历史 `assistant` 轮补一个最小占位 `{ type: 'reasoning', text: ' ' }`（并剥离对应轮的旧 `replayState` 避免块索引错位），立即原地重试 1 次并写入 `plugin:llm-fallback`（`kind: "history-patch"`、`reason: "missing-thinking"`）诊断记录；正常请求与其他 target 完全零侵入、零污染。
  - 若补偿重试后该 target 仍报同一 400，`classifyFailure()` 将其归类为 `fallback`（`reason: "history-compat"`）继续尝试链上下一个 target，不再一棍子终止整条回退链；真正的请求结构错误与显式 `codeActions` 覆盖行为保持不变。
- **验证**：全部 **165/165** 单元测试与 **15/15** 真实隔离宿主 DSH `0.3.0-rc.5` E2E 场景（含 19 份 V4 会话冷读门禁 0 损坏）全部通过。

## [0.6.9] - 2026-12-14

### Fixed & Compatible

- **DSH `0.3.x` compatibility (`0.3.0-rc.2`)**:
  - Widened `engines.dsh`, `@deepseek-ai/dsh-llm`, and `@deepseek-ai/dsh-session` peer ranges to `>=0.2.1-0 <0.4.0-0` (dropping the `<0.3.0-0` cap).
  - Resolved `appendPluginRecord` dual-compatibly in `lib/session-log.js` (`@deepseek-ai/dsh-session` on `0.2.x`, falling back to `@deepseek-ai/dsh-session-store` on `0.3.x`, with safe guard when unavailable).
  - Resolved the settings UI model catalog dual-compatibly in `lib/client.js` (`remote.models.catalog()` on `0.3.x` with fallback to `remote.session.modelCatalog()` on `0.2.x`, plus optional `ctx.inject(['remote.models'], ...)` retry on async mount).
- **Verification**: All **163/163** unit tests, **15/15** isolated DSH `0.3.0-rc.2` E2E scenarios (including V4 session cold-read gate: 19 logs, 0 corrupt), and 4× dark/light Playwright UI + interaction checks pass cleanly.

### 兼容与修复（中文）

- **全面兼容 DSH `0.3.x`（基于 `0.3.0-rc.2` 实测）**：
  - 将 `engines.dsh` 及 `peerDependencies` 中的 `@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-session` 放宽至 `>=0.2.1-0 <0.4.0-0`。
  - `lib/session-log.js` 兼容 `appendPluginRecord` 在 `0.3.x` 迁至 `@deepseek-ai/dsh-session-store` 的变更（`0.2.x` / `0.3.x` 双路径按需解析）。
  - `lib/client.js` 的 `useCatalogService` 优先调用 `0.3.x` 新增的 `remote.models.catalog()` 并回退兼容 `0.2.x` 的 `remote.session.modelCatalog()`，同时挂载可选 `ctx.inject(['remote.models'])` 异步重拉，修复设置页在 `0.3.0-rc.2` 下提示「模型目录加载失败」与无法保存的问题。
- **验证**：全部 **163/163** 单元测试、**15/15** 真实隔离宿主 E2E 场景（含 19 份 V4 会话冷读门禁 0 损坏）、以及中英深浅双主题 4 组 Playwright UI 与交互测试全部通过。

## [0.6.8] - 2026-12-11

### Fixed

- **Bound in-memory retry emitter maps (`lib/session-log.js`)**: `createRetryEmitter()` now enforces FIFO caps (`DEFAULT_MAX_SESSIONS = 1000`, `DEFAULT_MAX_CHAINS = 4000`, configurable via `options`) on its `states` and `chains` Maps to prevent unbounded memory growth in long-running processes.
- **Clean up temporary state files on write/rename failure (`lib/state-file.js`)**: `writeStateFile()` now unlinks its `.tmp-*` file on `writeFile`/`rename` errors before rethrowing so failed writes never leave stray temp files behind.

### Testing

- Added unit regression tests for retry emitter Map eviction and temp-file cleanup (162/162 passing).
- Added real-host V4 cold-read session log verification (`e2e/verify-sessions.mjs`) and the `multi-chain-retry` E2E scenario (`fake-a` exhausted → `fake-b` retry succeeds) plus a final full-sweep cold-read gate in `e2e/run.sh`.

## [0.6.7] - 2026-12-11

### Fixed

- **Retry events no longer corrupt stored sessions on reopen after fallback, restart, or concurrent side requests.**
  DSH validates `llm/retry` and `llm/retry-started` chains only when a stored session is reopened
  (not on append): one chain is `(turn, step, provider, policyKey)` with `retry` counting strictly
  `1, 2, 3…` under one session-unique `retryId`, `provider` must match the open `request/header`,
  and each `llm/retry-started` must pair once with an earlier scheduled attempt at the same
  coordinates. The emitter previously wrote a constant `policyKey` and a process-local counter
  as `retryId`, which caused reopen failures (`llm/retry skips its policy attempt sequence`) after
  falling back to a second target inside the same step or colliding across restarts.
  - Each retry chain now gets its own UUID-backed `retryId` and `policyKey`.
  - The emitter now tracks the latest `request/header` provider and skips emitting `llm/retry`
    when no header is present or the open provider differs (e.g., when a title or compaction
    request routes through `fallback` while the main conversation uses a direct provider).
  - Each chain locks its initial `(turn, step, provider)` and enforces strict `lastAttempt + 1`
    progression (updating state only after `session.append` succeeds), preventing cross-step
    writes from concurrent requests or skipped sequence numbers after transient append failures.
  - `llm/retry-started` is emitted at most once per scheduled attempt and reuses the scheduled
    coordinates; `findRetryChainViolation(log)` replays the host validator rules in unit tests.

### 修复（中文）
- **修复 `llm/retry` 事件在同一步 fallback、进程重启或并发副请求场景下导致会话日志「重开即损坏」**：
  DSH 仅在重开会话（冷读）时校验 `llm/retry` / `llm/retry-started` 的链式关系，追加时不校验。
  一条重试链定义为 `(turn, step, provider, policyKey)`，链内 `retry` 必须从 1 连续递增且共用
  全日志唯一的 `retryId`，`provider` 必须与最近一条 `request/header` 一致，`llm/retry-started`
  必须与更早同坐标的 `llm/retry` 一一配对且不可重复。此前发射器使用常量 `policyKey` 与进程内自增
  序号，导致同一步内 fallback 到下一个 target 时触发 `llm/retry skips its policy attempt sequence`，
  或在进程重启后 `retryId` 撞车。
  - 每条重试链现分配基于 UUID 的独立 `retryId` 与 `policyKey`。
  - 增量扫描同步跟踪最近一条 `request/header` 的 `provider`，缺失或不匹配时（如主对话直连、
    标题生成或压缩摘要走 `fallback`）静默降级不发射 `llm/retry`，仅保留 `plugin:llm-fallback` 记录。
  - 每条链锁定首次成功写入时的 `(turn, step, provider)` 并严格按 `lastAttempt + 1` 递增，
    防止并发请求跨 `step` 续写或单次 `append` 抛错后后续跳号写入。
  - `llm/retry-started` 仅在对应序号的 `llm/retry` 成功写入且尚未启动过时发射，沿用其坐标；
    新增 `findRetryChainViolation(log)` 完整回放宿主规则并补充回归测试。

## [0.6.6] - 2026-12-10

### Fixed

- **Stop leaking a high-cap target's `defaultMaxTokens` onto targets that did not declare one.**
  `aggregateModelInfo()` now reports `defaultMaxTokens` only when **every** enabled target
  declares a positive `defaultMaxTokens`. Previously, an undeclared target (such as a custom
  `glm-5.4` profile without `maxTokens`) was filtered out of the `Math.min`, causing the host
  to materialize another target's higher default (e.g. `deepseek-official`'s `256000`) onto
  the wire and trigger `400 {"code":"1210","message":"max_tokens参数非法：限制数值范围[1,131072]"}`.
  Leaving `defaultMaxTokens` unset on mixed chains lets `dsh-llm` apply each target's own
  default independently (or omit `max_tokens` when undeclared, matching direct calls).
- **Per-target `maxTokens` clamping before dispatch.**
  When a caller explicitly passes `options.maxTokens`, `attemptOnce()` now clamps it down to
  the target's declared `defaultMaxTokens` (`min(requested, cap)`, never raising) and records
  a `plugin:llm-fallback` (`kind: "maxTokens"`, `reason: "clamped"`) diagnostic event.
- **Target-level `max_tokens` range 400 errors now fail over instead of terminating the chain.**
  `classifyFailure()` now recognizes `max_tokens` / `max_completion_tokens` / `max_output_tokens`
  range/limit rejections under ambiguous 4xx codes (`INVALID_REQUEST`, `PI_AI_ERROR`, `UNKNOWN`)
  and classifies them as `fallback` (`reason: "parameter-range"`), while keeping genuine
  request errors (malformed tool schemas, missing fields), `CONTEXT_WINDOW_EXCEEDED`, and
  explicit `codeActions` overrides untouched.

### 修复（中文）
- **修复聚合 `defaultMaxTokens` 泄漏到未声明上限的目标导致 400（如 bigmodel `code: 1210`）**：
  `aggregateModelInfo()` 现改为**仅当链上每条启用的 target 都显式声明了 `defaultMaxTokens`
  时才上报聚合下限**。混合链中只要有未声明上限的 target，合成模型不再上报 `defaultMaxTokens`，
  避免宿主把其他高上限 target（如 `deepseek-official` 的 `256000`）强行物化到低上限 target
  （如 `131072`）的请求里；派发时由宿主按每个 target 自身配置分别补齐（未声明的则与直连一致不传
  `max_tokens`）。
- **新增派发前按 target 下调 `maxTokens`**：当调用方显式传入 `options.maxTokens` 时，
  `attemptOnce()` 在派发前会按目标声明的 `defaultMaxTokens` 向下裁剪（只下调、不上调），并写一条
  `plugin:llm-fallback`（`kind: "maxTokens"`、`reason: "clamped"`）会话记录便于追踪。
- **目标级 `max_tokens` 范围 400 改为 `fallback` 而非终止整条链**：`classifyFailure()` 现将
  `INVALID_REQUEST` / `PI_AI_ERROR` / `UNKNOWN` 中命中 `max_tokens` 范围/上限拒绝的错误归类为
  `fallback`（`reason: "parameter-range"`），确保即使调用方显式传入超限 `maxTokens` 也能顺利
  切到下一个健康 target；真正的请求结构错误、`CONTEXT_WINDOW_EXCEEDED` 与显式 `codeActions`
  覆盖行为保持不变。

## [0.6.5] - 2026-12-09

### Added

- **Manual probe and unlock controls in Live State (`Probe now`, `Unlock`, `Unlock all`).**
  Registered optional HTTP control routes (`GET /api/llm-resilience/status`,
  `POST /api/llm-resilience/unlock`, `POST /api/llm-resilience/probe`) via `connection` so
  users can immediately probe or unlock any circuit-broken target directly from the UI with
  inline per-row feedback and immediate `state.json` tombstone persistence.
- **Dedicated Settings tab (`settings.section`, `llm-fallback`) and plugin-detail jump button.**
  The full configuration form now lives directly inside DSH **Settings → Model fallback chain**
  (right after Models) with no README wall above it. Clicking `Configure chain` from
  `Settings → Models` switches directly to this tab; the plugin detail page keeps its config
  form and adds a `Jump to config` action button in the header.

### Changed

- **Shortening `lockMinutes` (`lockMs`) immediately clamps active locks.**
  Reducing the lock duration now recalculates `min(oldLockedUntil, lockStart + newLockMs)`
  on existing locked entries (transitioning already-elapsed locks straight to `half-open`)
  and persists the tightened timestamp so cross-process merges honor the shorter lock.
  Persisted `state.json` is also loaded on plugin startup (`apply()`), so active locks show
  up immediately without waiting for the first chat turn.
- **Simplified circuit-breaker recovery configuration and layout hierarchy.**
  Merged the dual probe toggles (`probe.enabled` + `probe.background`) into a single 3-way
  **Recovery after lock expires** selector (`sync` / `background` / `none`) with a dynamic
  1-line explanation; tucked `probe.timeoutMs`, `probe.maxTokens`, `probe.prompt`, and
  `stateFile` into a default-collapsed **Advanced parameters** disclosure (auto-expanded when
  any advanced field has a validation error); and moved **Live state** to the top of the card
  right below the enable switch.

### 新增（中文）
- **运行状态新增「立即探活」「手动解锁」「全部解锁」控制**：通过可选注入 `connection`
  注册控制路由（`GET /api/llm-resilience/status`、`POST /api/llm-resilience/unlock`、
  `POST /api/llm-resilience/probe`），无需等待熔断倒计时结束即可在界面直接触发单目标探活
  或强制解锁，附带行内结果反馈并立刻写入 `state.json`（含 tombstone，跨进程不复活旧锁）。
- **新增「设置 → 模型回退链」独立页签，插件详情页顶部新增「跳到配置」按钮**：打开设置即可
  直达实时状态与目标链配置，不再被插件详情页上方的大段 README 挡住；从「设置 → 模型」点击
  「配置回退链」会直接在弹窗内切到该页签，插件详情页仍保留完整配置区并可在顶部一键直达。

### 变更（中文）
- **缩短锁定时长（`lockMinutes`）立刻收紧已有锁，且启动即加载持久化熔断状态**：调小锁定时长
  并保存后，已在锁定中的目标会立即按 `min(旧到期时间, 锁定起点 + 新时长)` 重算（已到期的直接
  进入 `half-open` 并落盘覆盖旧长锁）；插件启动时即同步读取 `state.json`，打开界面即可看到
  真实锁定状态，不再等到第一次对话才加载。
- **精简熔断恢复配置并优化页面层次**：将原先容易混淆的两个探活开关合并为「锁到期后的恢复方式」
  三选一下拉框（`先同步探活再恢复` / `后台探活，不阻塞当前请求` / `不探活，到期直接放行`）并配
  动态一句话说明；将「探活超时」「探活 maxTokens」「探活 prompt」「状态文件路径」收进默认折叠
  的「高级参数」（有校验报错时自动展开）；将「运行状态」置顶到启用开关正下方，打开页面第一眼
  就能看状态、点探活、点解锁。

## [0.6.4] - 2026-12-06

### Added

- **Quick-access configuration entries in Settings → Models and the chat model selector.**
  Added a lightweight status card at the bottom of `Settings → Models` (`settings.models.footer`)
  and a compact menu row at the bottom of the composer model picker (`conversation.input.model.options`).
  Both show live chain status and jump directly to the plugin configuration page via
  `pluginNavigation.openBundle('@magic6/dsh-llm-resilience')` (optionally injected so minimal
  profiles without plugin-manager stay unaffected), while keeping `plugins.bundle.config` as the
  single source of truth for the full form.

### Fixed

- **Foreground probe no longer leaks `probing` lock when the global deadline expires.**
  If `budget.remainingMs() <= 0` hit right after `breaker.beginProbe()` claimed a
  `half-open` target (or if `#runProbe()` threw unexpectedly), `failBudget()` threw
  before the `try/finally` block, leaving the target permanently stuck in `probing`
  for the rest of the process lifetime. The probe claim is now released on every exit
  path.
- **No ghost `llm/retry` UI card when the global budget is exhausted, and `maxRetries`
  matches the actual retry count.** `attemptTarget()` now checks `budget.stopReason()`
  before emitting `llm/retry` or logging a retry wait (preventing a stuck retry indicator
  when `maxAttempts` or `maxTotalMs` has already been reached), and passes
  `maxRetries: schedule.length` instead of `schedule.length + 1` so the chat indicator
  counts `1/5…5/5` instead of `1/6…5/6`.
- **Probe timeouts are classified as `TIMEOUT` rather than `ABORTED`.** When the internal
  probe timer aborts a hanging probe while the caller's signal is still live, `#runProbe()`
  now reports `code: 'TIMEOUT'` so logs and session records reflect the real cause.
- **Retry emitter recovers if `session.log` shrinks or resets.** `createRetryEmitter()`
  now resets its incremental scan cursor when `session.log.length < state.scanned`
  instead of staying frozen on stale `turn`/`step` coordinates.
- **Settings UI dropdown width, section alignment, and double-submit guard.** Removed the
  inherited `max-width: 240px` cap on `.ccWrap .ccSelect` so provider/model/effort
  dropdowns fill their full grid columns and align with the right-hand chevron; changed
  section-level hints from `ccSubHint` (44px switch indent) to flush-left `ccHint`;
  unified `limits`, `breaker`, and `toolCalls` headers under `.lfSectionHead`; and added
  an in-flight `saving` guard to the Save button.

### 新增（中文）
- **在「设置 → 模型」底部与聊天「模型选择器」下拉菜单新增配置直达入口**：保留插件详情页
  （`plugins.bundle.config`）作为唯一完整表单，同时在「设置 → 模型」底部提供轻量状态摘要卡
  与「配置回退链」按钮（点击自动关闭设置弹窗并直达插件配置页），在输入框模型选择器底部提供
  与原生样式一致的「模型回退链」快捷行（显示当前启用目标数，点击直达配置页）；通过可选注入
  `pluginNavigation` 挂载，不影响不含插件管理器的精简 profile。

### 修复（中文）
- **修复前台探活在全局超时边界下永久卡死 `probing` 状态**：`beginProbe()` 抢占探活资格后若
  `remainingMs <= 0` 触发 `DEADLINE_EXCEEDED`（或探活异常抛出），此前未进入 `finally` 释放
  探活锁，导致目标在进程生命周期内永远不可用；现已在所有退出路径释放探活资格。
- **修复全局预算耗尽时的幽灵重试提示与 `maxRetries` 计数偏大 1**：发射 `llm/retry` 前先检查
  全局预算，避免已达 `maxAttempts`/`maxTotalMs` 仍向聊天流塞入不会执行的重试卡片；同时将
  `maxRetries` 修正为实际重试次数 `schedule.length`（与宿主 `dsh-llm-retry` 口径一致）。
- **修复探活超时归因**：内部探活定时器触发时显式归类为 `TIMEOUT`，不再混为 `ABORTED`。
- **修复 `session.log` 缩短/重建时重试事件坐标游标卡死**：检测到日志长度回退时自动从头重扫。
- **修复设置页下拉框宽度与视觉细节**：解除 `.ccSelect` 继承的 `max-width: 240px` 限制（解决
  下拉框与右侧箭头脱节问题），修正分区说明误缩进，统一各分区标题分隔线，并为保存按钮补充
  防双击并发保护。

## [0.6.3] - 2026-12-05

### 新增
- **重试过程在聊天流里可见。** 此前重试完全静默：用户只看到卡顿，不知道正在重试、
  第几轮、还要等多久。现在向会话日志追加宿主的一等事件 `llm/retry` /
  `llm/retry-started`，宿主 `dsh-client-ui-chat` 的 `model-retry` 节点自动渲染出
  「正在重试模型请求（N/M）· Xs」，带实时倒计时（4s→1s 逐秒递减）与可展开详情。
  **零前端代码**：复用官方组件，样式与原生重试完全一致并随宿主升级。
  拿不到会话、推算不出 turn/step、append 抛错时一律静默退化为原有 `plugin:` 记录，
  绝不影响正在进行的请求；旧记录继续写，向后兼容。

### 修复
- **并发请求的重试链会串。** 标题请求与主请求共用同一个 sessionId，而链计数器原先是
  方法内局部变量，两者都从 `chain-1` 开始 → retryId 撞车、事件互相覆盖。改为实例级
  计数器，并按 `sessionId|chainId` 分别记忆 retryId，两条链各自独立（`llm-resilience:1`
  / `:2`）。

### 变更
- `publish.yml` is now the shared release workflow, byte-identical across the three
  `@magic6/dsh-*` repositories (`contents: write`, a Release step, and a gate that creates
  the GitHub Release whenever the tests and the version gate passed and the version is on
  npm — including the laptop-fallback path, which used to skip the Release; that is why
  0.6.2 has none). CONTRIBUTING no longer tells you to wait for npm/cli#9969: recreating the
  npm trusted-publisher record is the fix (verified on dsh-compaction-policy-engine).
- The context-recovery e2e scenario (`400context,ok,ok` → host compaction → retry through the
  chain) is opt-in rather than part of the default suite: `E2E_HOST_RECOVERY=1 e2e/run.sh`, or
  `e2e/run.sh context-recovery`. It verifies the *host's* compaction loop, which only accepts a
  summary shorter than the content it replaces — a fresh headless session barely has any, and
  what ends up in that shadow varies by platform: stable on macOS (8/8), fails on the ubuntu CI
  runner (the 0.6.2 CI run was 13/14 for exactly this reason). `context-overflow`, the scenario
  that pins the plugin's own contract, stays in the default suite.

### 文档
- `package.json` 的 `description` 改为**中文优先**（`中文主句。English sentence.` 这种写法）。
  这一行是 npm 列表页和插件市场卡片上显示的内容，也是用户点进 README **之前**看到的唯一
  一句话——此前它是纯英文，而 README 早已是中文优先，于是中文用户第一眼看到的是英文。
  DSH 插件的主要用户是中文用户，中文是主体，英文只能作为附加。


## [0.6.2] - 2026-12-02

### Fixed

- **The settings page no longer overflows horizontally or glues controls together.** The
  0.6.1 visual refresh was shipped without being looked at in a real browser. Measured
  with Playwright against a real host: every section was `display:block`, so its `gap` never
  applied and switches sat flush against the inputs above them; `<input>` elements kept the
  browser's `content-box` sizing (the host's reset only covers `<select>`), so a
  `width:100%` input was 22px wider than its grid cell and the card's right edge — "Add
  target", "Reasoning effort", "Jitter" — was clipped; field labels were inline elements
  that only happened to wrap; and the off-state switch track used the card's own background
  colour, which in dark mode read as a broken checkbox. Sections are now real flex columns,
  inputs/selects/buttons are `border-box`, fields are explicit columns, and the switch
  matches the host's own 36×20 control (`brand-primary` / `label-primary-foreground` /
  `switch-thumb`).
- **Validation errors are red.** The shared config-card kit referenced
  `--dsw-alias-label-error`, a token that does not exist in DSH 0.2.2 (checked against all
  440 tokens the host exposes, in both themes), so `.ccError` text never rendered in the
  error colour. The vendored copy now uses `--dsw-alias-state-error-primary`.
- **Fresh installs no longer carry `probe.maxTokens: 1` in the bundle patch.** 0.5.6 moved
  the schema default to `256` — a probe budget of `1` is spent entirely on reasoning and
  the probe reports a healthy target as broken — but left `cordis.patch.yml` at `1`, and
  which value a new user ended up with depended on how the host composed the layers. The
  patch now matches the schema, and a unit test pins every value written in the patch to
  the schema default (verified red when the patch is reverted to `1`).

- **The DSH compatibility range is no longer read two different ways.** `peerDependencies`
  and `engines.dsh` said `>=0.2.1-0 <0.3.0-0`. The host evaluates that with
  `semver.satisfies(…, { includePrerelease: true })`, so it accepts `0.2.2-rc.5`; strict
  semver — npm, `peer-dependency-check`-style tooling, anyone reading the manifest — rejects
  it, because a prerelease only matches a range whose own tuple it shares. The range is now
  enumerated per tuple (`>=0.2.1-0 <0.2.2-0 || >=0.2.2-0 <0.3.0-0`), which both evaluators
  read identically for every released 0.2.x version (0.2.1-rc.5, 0.2.1, 0.2.2-rc.5, 0.2.2,
  0.2.3 in; 0.3.0-rc.1 and 0.1.9 out) and rejects nothing that was accepted before.
### Changed

- The route is shown once (header chip, explanation as its tooltip) instead of twice;
  "Enable plugin" is a host-style row with a sub-hint; every section shares one header
  treatment; the reasoning-effort note is one sentence instead of a paragraph.
- Millisecond fields show a conversion hint (`600000` → `≈ 10min`, `10000` → `≈ 10s`).
- **Save / Discard are pinned to the bottom of the scroll area**, and "Saved" dismisses
  itself after 2.5 s. Editing the first of four targets no longer means scrolling ~1500px
  to reach the save button.
- When five numeric columns would be squeezed below ~120px each (a 1024px-wide window
  gives a 662px card), the retry grid wraps to three columns via a container query.
- Field labels are 12px `label-secondary` (were 11px `label-tertiary`, hard to read in dark
  mode).

### Added

- **`npm run test:ui`** — settings-page verification in a real browser. `scripts/ui-host.sh`
  boots an isolated `DSH_HOME` with the working tree linked in; `scripts/ui-shot.mjs` runs
  `zh-CN` / `en-US` × light / dark, switching the theme through the real path
  (Settings → General → Appearance, asserted via `data-ds-theme-source`), and fails on any
  console error, any horizontal overflow, a switch that is not 36×20, or any `var(--…)` in
  `client.js` that does not resolve on the card. It also replays a real edit: add a target →
  blocked by validation → discard → disable a target → rename → save → reload → value
  persists → restore. `0.6.1` fails it on overflow and on the missing token; `0.6.2` passes
  all four cells plus a 1024px-wide window. Playwright is not a runtime dependency: point
  `PLAYWRIGHT_MODULE` at an existing install, or `npm install && npx playwright install
  chromium`. See CONTRIBUTING.md.
- `yaml` as a devDependency (^2.9.1, the version DSH itself ships) for the patch/schema
  test only.

- Two end-to-end scenarios for a real context overflow. A provider reporting it as
  `400 {"code":"context_length_exceeded"}` must come out of the chain as
  `CONTEXT_WINDOW_EXCEEDED` — the host's own recovery code — not as `INVALID_REQUEST`,
  and the chain must neither switch targets nor retry on its own (a different target
  cannot fit the context either). The second scenario proves the recovery loop works
  *through the chain*: the host's compaction summary request and the post-compaction retry
  both go to the same target and succeed, while the second target is never contacted.

- Both harnesses now fail loudly instead of misbehaving when a previous run left something
  behind. `e2e/run.sh` frees its fake-server ports before starting and aborts if either
  server does not come up (a stale listener used to receive the scenarios silently — the
  run then reported four failures that had nothing to do with the code). `ui-host.sh start`
  returns as soon as the host prints its URL even when its output is captured with
  `$(…)` — the `cd … && nohup dsh … &` form left a subshell holding the captured stdout
  open for the lifetime of the host.## [0.6.1] - 2026-11-30

### Changed

- **Settings page visual refresh.** Checkboxes render as switches; every fallback target is a
  raised card with a numbered badge and an editable title; provider / model / reasoning effort and
  the five retry parameters sit in equal-width grids; text links became ghost buttons; the live
  breaker table shows colored state pills; `<select>` chevrons follow the host theme. Only host
  design tokens are used (no hard-coded colors) and the shared config-card kit stays vendored
  unchanged.
- **The plugin list card shows a localized title, description and icon** (`locale/en.json`,
  `locale/zh.json`, `icon.svg`) instead of the bare package name.

## [0.6.0] - 2026-11-25

### Fixed

- **A chain that contains a model without thinking metadata no longer rejects every
  explicit reasoning effort.** The host validates `reasoningEffort` against the synthetic
  `fallback/auto` model before the request reaches this plugin. The synthetic model used to
  declare only the intersection of target capabilities, so a manually added model with no
  thinking config made `max` fail the whole turn with
  `provider "fallback" model "auto" does not support reasoning effort "max"`. **This was
  reported on 0.5.8 and reproduced unchanged on 0.5.10**; the GLM model in the report
  actually accepts `max`, but DSH had not discovered its `reasoningEfforts`. The synthetic
  model now always advertises the standard levels plus provider-specific levels found on
  targets, and each target decides what to send. A target whose metadata is missing gets
  its default behavior and a one-time warning naming the missing declaration — the chain
  no longer silently loses every level, and the misconfiguration is diagnosable.
- The adapter maps the requested level to the nearest level a target actually declares
  (`off=0`, `minimal=10`, `low=25`, `medium=50`, `high=75`, `xhigh=90`, `max=100`; ties go
  to the higher level). An unknown name falls back to the highest declared level, then the
  target default. A target with no reasoning metadata receives **no** effort parameter and
  uses its own default. A target whose metadata is stale can still reject the level at
  runtime; the adapter then reads the supported levels from the error, retries the nearest,
  and finally retries once without the parameter.

### Added

- Per-target `reasoningEffort` (default `auto`). `auto` follows the session selection;
  a concrete value pins that target and is still mapped to what the target supports.
- The settings card shows an effort dropdown per target, built from the model catalog's
  declared levels plus the standard levels. `auto` is the default.
- `lib/effort.js` with shared ranking/aliasing/mapping helpers and `test/effort.test.js`.
- Session records (`plugin:llm-fallback`, `kind: "effort"`) when a level is mapped,
  omitted, or rejected-and-retried, so a mismatch is diagnosable. A target that declares
  no reasoning support also logs a one-time warning naming the likely fix
  (`reasoningEfforts` / `modelOverrides.reasoningEfforts` in the provider profile) instead
  of silently dropping the requested level.
- Two end-to-end scenarios: `effort-map` (session `max`, target declares only low/high,
  target receives `high`) and `effort-omit` (fallback to a target with no thinking metadata,
  which receives no effort parameter). `0.5.10` fails both with the exact reported error;
  `0.6.0` passes all 12 scenarios on DSH 0.2.2-rc.5 and runs the effort scenarios on
  DSH 0.2.1-rc.5.

### Documentation

- README (both languages) and `DESIGN.md` document the validation-before-dispatch problem,
  the 0–100 scale, the fallback order, and the settings UI.

## [0.5.10] - 2026-11-25

### Added

- `e2e/run.sh drop-mid-tool` — a tool call is cut off mid-`arguments`. Tool-call chunks
  are held until `block-end`, so the host must never see the half-built call; the run
  should fall back transparently. This closes the last "tool-call retry specifics" gap
  listed in `DESIGN.md` §11.

Ten scenarios now; `0.5.5` fails 2 of them, `0.5.10` passes all 10.

## [0.5.9] - 2026-11-25

### Added

- Two more e2e scenarios, and a corrected one:
  - `probe-refail` — a probe that fails must **re-lock** the target, not let it back in;
  - `drop` — content delivered, then the stream dies. The turn is replayed by the host and
    the user sees **exactly one** copy of the content.
- `exhausted` now asserts the error code (`FALLBACK_EXHAUSTED`) and that the last real
  failure survives in the message, not merely that the run failed.

### Fixed

- The `drop` scenario was asserting the wrong thing. It expected "target 2 must never be
  contacted", but step replay legitimately contacts it: the plugin refuses to append a
  second target's output after content was already delivered, hands the failure to the
  host, and the replay skips the failed target. The assertion now checks what a user
  actually experiences — one coherent answer, no half-finished prefix — instead of an
  implementation detail. **A wrong assertion is worse than no test**: it reads as verified.

  This also required fixing the fake server: `drop` used to send `[DONE]` before closing,
  which pi-ai treats as a clean end, so the scenario never reached the branch it named.

## [0.5.8] - 2026-11-25

### Added

- **An end-to-end layer (`e2e/`, `npm run test:e2e`).** A real `dsh` is started in an
  isolated `DSH_HOME` with this package installed, against two scripted fake providers on
  `127.0.0.1`. Assertions check *who was called, how many times and with what budget* —
  not merely that the process exited cleanly.

  This exists because of a specific mistake: on 2026-11-24 the plugin appeared fine in
  production ("no more errors"), when in fact the session had been switched to call a
  provider directly and the chain was never entered. **A green run with no traffic proves
  nothing**, and unit tests cannot see these failures at all — their adapter is a fake.

  Seven scenarios: `baseline`, `upstream400`, `genuine400`, `transient500`, `exhausted`,
  `malformed`, `breaker` (four rounds covering the real `background: true` probe
  semantics). Verified as a regression net: **0.5.5 fails 2 of them** (the wrapper-400
  no-op and the `maxTokens: 1` probe), **0.5.8 passes all 7**. That comparison is now the
  acceptance rule for any new scenario — a test that is always green is not a test.

- CI runs the e2e suite on `ubuntu-latest` with a pinned `dsh`; no API keys are involved.

### Documentation

- README (both languages) gained an "end-to-end self-check" section; `DESIGN.md` now
  separates scenarios that exist from scenarios that are still gaps, instead of claiming
  the whole list.

## [0.5.7] - 2026-11-25

### Documentation

- README (both languages) now carries a **tested platforms** table — only
  environments where the suite was actually run are listed — and a **reporting a
  problem** section pointing at the new issue templates.
- `.github/ISSUE_TEMPLATE/` added: `bug_report.yml` (asks for the version, platform,
  verbatim `code`/`message` and the breaker state file) and `config_question.yml`.

## [0.5.6] - 2026-11-24

### Fixed

- **Gateway-wrapped upstream 4xx is now a target-level fault, not a request
  error.** A gateway can return `400 {"code":"upstream_error"}` for a request
  whose body is fine; pi-ai sees the literal `400` and classifies it as
  `INVALID_REQUEST`, which the chain treated as `fail` — so the whole fallback
  chain became a no-op at the first target. Such failures now fall back to the
  next target. Genuine request errors (invalid tool schema, oversized payload,
  missing field) carry none of those markers and still fail fast. Explicit
  `codeActions.INVALID_REQUEST` overrides still win.

- **The health probe can now actually succeed.** It defaulted to `maxTokens: 1`, which a
  reasoning model spends entirely on thinking: the response comes back empty, pi-ai reports
  `EMPTY_RESPONSE`, and the probe declares a healthy target broken. Measured in stream
  mode: `1` and `16` → `finish_reason=length` with no content; `64` → content (non-stream
  DeepSeek needs ~256). The default is now `256`. Without this the recovery path was dead
  code: the target re-locked every `lockMs`, forever.
- **An inconclusive probe no longer re-locks a healthy target.** Even with a sane budget a
  probe can fail for reasons that describe the probe, not the target (`EMPTY_RESPONSE`,
  `INVALID_REQUEST` from providers that reject degenerate requests). Treating those as
  failure means the recovery check can never succeed. They are now *inconclusive*: the lock
  is released (same path as a successful probe, tombstone included) and real traffic
  decides. Gateway-wrapped upstream faults stay conclusive — real requests hit them too.

### Added

- A `plugin:llm-fallback` session record (`kind: "stop"`) whenever the chain
  deliberately stops instead of switching targets, carrying the failure code
  and the classification reason. The host mounts no console exporter for
  `ctx.logger`, so without this record "why did it not fail over" was
  unanswerable from logs.
- `kind: "probe"` records now distinguish `phase: "failed"` from
  `phase: "inconclusive"`, so "the target came back but our probe was too dumb to see
  it" is visible instead of looking like another failure.

### Changed

- **Releases now go through npm OIDC trusted publishing**, not a local token.
  `.github/workflows/publish.yml` publishes on a `vX.Y.Z` tag and refuses to run
  when the tag, `package.json` and the CHANGELOG top section disagree.
  CONTRIBUTING documents the one-time trusted-publisher setup.
## [0.5.5] - 2026-11-22

### Fixed

- Host compatibility range now includes DSH `0.2.1-rc.x` as well as `0.2.2-rc.x`.
  DSH 0.2.1 rejects `engines.dsh >=0.2.2-0`, so the previous manifest blocked
  installation even though the plugin runs on 0.2.1.
- README: state the supported DSH versions.

## [0.5.4] - 2026-11-16

### Fixed

- Bundle entry and client module identities now use the scoped npm package name,
  so the installed package resolves at runtime and its settings page pairs with
  the correct plugin row.
- README: profile override examples use the scoped package name.

## [0.5.3] - 2026-11-16

### Changed

- npm package renamed to `@magic6/dsh-llm-resilience`; npm requires a scoped
  package for the first automated publish.
- README: update the npm installation command.

## [0.5.2] - 2026-11-16

### Added

- npm distribution: install with `dsh plugin --profile web add dsh-llm-resilience`.

### Changed

- README: document npm installation and use absolute links for the language switch.

## [0.5.1] - 2026-11-16

### Changed

- README: add a visible English / Simplified Chinese language switch.

## [0.5.0] - 2026-11-16

First public release. The plugin was built from a concrete failure mode observed in the
author's deployment of **OpenDesign Go** (intermittent tool-call stream and API connection
failures); it is an independent project and is not affiliated with OpenDesign.

### Added

- Synthetic provider route (`fallback/auto`) with an ordered chain of real provider/model
  targets.
- Per-target retry budget, configurable multiplier (including 1.5), jitter and delay cap.
- Error classification: entitlement/membership/quota 500 → fallback; transient errors →
  retry; invalid requests → fail; `IMAGE_OFFLOAD_REQUIRED` and `CONTEXT_WINDOW_EXCEEDED`
  pass through unchanged.
- Streaming-safe tool-call buffering; malformed model-generated tool calls can be retried
  without duplicate output.
- Step-replay continuation with rotation across the whole chain; chain-tail failures are
  retried in place.
- Persistent circuit breaker per `provider + model`, half-open probes (foreground and
  background), multi-process state file with tombstones.
- Global deadline and attempt cap.
- Session observability and a settings-page chain editor with live breaker state.
- 90 `node --test` cases and isolated DSH end-to-end smoke coverage.

### Changed

- Package and repository renamed from `dsh-llm-fallback` to `dsh-llm-resilience`. The
  profile entry id remains `llm-fallback` for settings compatibility.
- Default breaker state file is now
  `$DSH_HOME/storages/llm-resilience/state.json`. Set `stateFile` explicitly to reuse an
  older breaker file.
- Replay envelopes written under the old package name are still accepted.
- README and DESIGN rewritten for the public release; added a Chinese README, security
  policy, contribution guide and CI.

Earlier internal versions are preserved in the private development history.
