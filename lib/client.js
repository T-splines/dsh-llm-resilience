/**
 * Browser half of dsh-llm-resilience: the fallback-chain card on the plugin's own page
 * (Plugins → Installed → @magic6/dsh-llm-resilience), registered into `plugins.bundle.config`.
 *
 * Served verbatim (no build step), so the few policy formulas this card needs —
 * nominal backoff and jitter bounds — are inlined here. `test/client.test.js`
 * pins them against `lib/policy.js`, so the preview cannot drift from what the
 * adapter actually waits.
 *
 * Every field writes through `ctx.configForms.get('llm-fallback')`, the profile
 * entry id whose `Config` owns this document. A non-loopback browser only gets a
 * memory view; the card says so and renders no values rather than passing the
 * plugin defaults off as the host's policy.
 *
 * @module dsh-llm-resilience/client
 */

window.__ModuleLoader__.load({
	id: '@magic6/dsh-llm-resilience',
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;

		const react = require('react');
		const jsx = require('react/jsx-runtime');

		const NS = 'llm-fallback';
		/** npm 包名：`plugins.bundle.config` 用它与「已安装插件」里的行配对。 */
		const PACKAGE_NAME = '@magic6/dsh-llm-resilience';
		const DEFAULT_ROUTE = 'fallback';

		const zh = {
			title: '模型回退链',
			hint: '这条合成 provider 按顺序尝试下面的目标。每个 target 有独立的重试预算和退避；连续失败会熔断，锁到期后先探活再恢复。',
			enabled: '启用插件',
			enabledHint: '停用后合成 route 不提供模型、也不接管请求；链配置保留。',
			route: '合成 route',
			routeHint: 'route 在插件加载时固定；改名需要修改配置并重启 dsh。',
			targets: '目标链',
			targetCount: '{total} 条目标 · {enabled} 条参与',
			targetsEmpty: '链为空：合成 route 保持 dormant，不提供模型。至少添加一个目标后才会接管请求。',
			addTarget: '添加目标',
			enableTarget: '参与链',
			labelPlaceholder: '显示名（可选）',
			provider: 'provider',
			model: 'model',
			reasoningEffort: '思考强度',
			effortAuto: '自动（跟随会话）',
			effortHint: '思考强度默认 auto（跟随会话）；目标不支持的档位会就近映射，映射不上就省略该参数、用目标默认值。',
			maxRetries: '重试次数',
			initialDelay: '首次等待 (ms)',
			multiplier: '倍率',
			maxDelay: '等待上限 (ms)',
			jitter: '抖动 (0–1)',
			plan: '重试计划',
			planTitle: '重试计划',
			planSub: '首次请求失败后，最多再试 {n} 次：',
			planNone: '重试次数为 0：首次失败后直接进入下一个目标。',
			planRow: '第 {n} 次',
			planRange: '{low} – {high}',
			planJitterNote: '每行是四舍五入后的名义等待；实际值在抖动范围内随机。',
			planTotal: '名义总等待 {total}',
			planTruncated: '……共 {n} 次重试',
			moveUp: '上移',
			moveDown: '下移',
			remove: '移除',
			disable: '已禁用',
			breaker: '熔断锁',
			breakerHint: '按 provider + model 独立记账。连续失败达到阈值后暂停使用；调小锁定时长后，已有锁会立刻按新时长收紧。',
			failureThreshold: '失败阈值',
			lockMinutes: '锁定时长（分钟）',
			probeMode: '锁到期后的恢复方式',
			probeModeSync: '先同步探活再恢复（默认）',
			probeModeBackground: '后台静默探活（不拖慢当前请求）',
			probeModeNone: '直接恢复尝试（不探活）',
			probeModeSyncHint: '锁到期后，下一次请求先发一条最小测试消息；成功立刻恢复，失败则再锁一轮。',
			probeModeBackgroundHint: '锁到期后，当前请求直接跳过该目标并走下一条，同时在后台静默探活；下一次请求按探活结果决定是否恢复，不拖慢当前对话。',
			probeModeNoneHint: '锁到期后不发探针，直接把下一次真实请求发给该目标。',
			advancedParams: '高级参数',
			advancedParamsHint: '探活超时、maxTokens、测试文本与状态文件路径',
			probeTimeout: '探活超时 (ms)',
			probeMaxTokens: '探活 maxTokens',
			probePrompt: '探活 prompt',
			limits: '单次请求预算',
			limitsHint: '跨 target、跨重试累计；重试等待也计入总时限。0 表示不限制。',
			maxTotalMs: '总时限 (ms)',
			maxAttempts: '最多请求数',
			live: '运行状态',
			liveHint: '每 4 秒同步一次熔断状态；可随时手动探活或立即解锁。',
			liveEmpty: '还没有运行状态：链为空或尚未启用任何目标。',
			liveDisabled: '插件已停用，运行状态可能来自停用之前。',
			liveUpdated: '更新于 {age}前',
			liveFailureCount: '连败 {n}',
			liveLockCount: '累计锁 {n} 次',
			liveRemaining: '剩余 {time}',
			liveError: '读取运行状态失败：{message}',
			liveStateClosed: '正常',
			liveStateOpen: '已锁定',
			liveStateHalfOpen: '待探活',
			liveStateProbing: '探活中',
			liveStateUnknown: '未知',
			liveProbe: '立即探活',
			liveProbing: '探活中…',
			liveUnlock: '手动解锁',
			liveUnlocking: '解锁中…',
			liveUnlockAll: '全部解锁',
			liveProbeOk: '探活成功（{time}），已恢复',
			liveProbeInconclusive: '探针无定论（{code}），已放行给真实请求',
			liveProbeFail: '探活失败（{code}）',
			liveUnlocked: '已手动解锁',
			liveUnlockedAll: '已解锁全部目标',
			liveActionError: '操作失败：{message}',
			jumpToConfig: '跳到配置',
			stateFile: '状态文件',
			stateFileHint: '只存熔断计数与时间，不写密钥。',
			toolCalls: '工具调用',
			retryMalformed: '重试「模型输出损坏」的工具调用',
			retryMalformedHint: '只覆盖工具参数 JSON 非法等 LLM 输出问题——重发整个请求是安全的。工具真正执行失败（文件不存在、命令非零退出）不会被重试，因为可能有副作用。',
			save: '保存',
			discard: '放弃改动',
			unsaved: '有未保存的改动',
			loading: '正在读取配置…',
			catalogLoading: '正在读取会话模型目录…',
			catalogFailed: '模型目录加载失败，provider / model 暂时无法选择；修好后才能保存。',
			catalogRetry: '重新加载目录',
			catalogBlocked: '模型目录未就绪，暂时不能保存。',
			selectPlaceholder: '请选择',
			notInCatalog: '（不在目录中）',
			unavailable: '这个浏览器读不到主机上的 fallback 配置（dsh 只给非环回地址内存态视图）。为避免把默认值冒充成真值，这里不显示任何字段；请在本机用 127.0.0.1 打开设置页。',
			readOnly: '主机配置对这台客户端只读：下面是真实生效值，但不能在这里修改。',
			writeRefused: '写入未被主机接受：配置没有保存。',
			invalid: '有字段不合法，修好后再保存：',
			saved: '已保存',
			errProvider: '第 {n} 条：provider 不能为空',
			errModel: '第 {n} 条：model 不能为空',
			errMaxRetries: '第 {n} 条：重试次数必须是 ≥0 的整数',
			errInitialDelay: '第 {n} 条：首次等待必须 > 0',
			errMultiplier: '第 {n} 条：倍率必须 > 1',
			errMaxDelay: '第 {n} 条：等待上限必须 ≥ 首次等待',
			errJitter: '第 {n} 条：抖动必须在 0–1 之间',
			errSelf: '第 {n} 条：provider 不能等于合成 route',
			errDuplicate: '第 {n} 条：与前面的目标重复',
			errFailureThreshold: '失败阈值必须是 ≥1 的整数',
			errLock: '锁定时长必须 > 0 分钟',
			errProbeTimeout: '探活超时必须 > 0',
			errProbeMaxTokens: '探活 maxTokens 必须是 ≥1 的整数',
			errProbePrompt: '探活 prompt 不能为空',
			errMaxTotalMs: '总时限必须是 ≥0 的毫秒数',
			errMaxAttempts: '最多请求数必须是 ≥0 的整数',
			errProviderUnknown: '第 {n} 条：provider 不在当前会话的模型目录中',
			errModelUnknown: '第 {n} 条：model 不在该 provider 的目录中',
			errStateFile: '状态文件路径不能为空',
			entryConfigure: '配置回退链',
			entryActive: '已启用 · {enabled}/{total} 条目标参与',
			entryEmpty: '已启用 · 尚未添加目标（待配置）',
			entryDisabled: '已停用 · 共 {total} 条目标',
			entryUnavailable: '需在本机 127.0.0.1 查看或修改配置',
			menuLabel: '模型回退链',
			menuActive: '{enabled} 条目标',
			menuEmpty: '未配置',
			menuDisabled: '已停用',
		};

		const en = {
			title: 'Model fallback chain',
			hint: 'This synthetic provider walks the targets below in order. Each target keeps its own retry budget and backoff; repeated failures trip a circuit breaker, and a lock is re-probed before the target is used again.',
			enabled: 'Enable plugin',
			enabledHint: 'When off, the synthetic route serves no models and takes over no requests; the chain is kept.',
			route: 'Synthetic route',
			routeHint: 'The route is fixed when the plugin loads; renaming it requires a config edit and a dsh restart.',
			targets: 'Target chain',
			targetCount: '{total} target(s) · {enabled} enabled',
			targetsEmpty: 'The chain is empty: the synthetic route stays dormant and serves no models. Add at least one target to take over requests.',
			addTarget: 'Add target',
			enableTarget: 'In chain',
			labelPlaceholder: 'Display name (optional)',
			provider: 'provider',
			model: 'model',
			reasoningEffort: 'Reasoning effort',
			effortAuto: 'Auto (follow session)',
			effortHint: 'Reasoning effort defaults to auto (follows the session); a level the target does not declare is mapped to the nearest one, or omitted so the target default applies.',
			maxRetries: 'Retries',
			initialDelay: 'First wait (ms)',
			multiplier: 'Multiplier',
			maxDelay: 'Wait cap (ms)',
			jitter: 'Jitter (0–1)',
			plan: 'Retry plan',
			planTitle: 'Retry plan',
			planSub: 'After the first request fails, up to {n} more attempt(s):',
			planNone: 'Zero retries: the first failure moves straight to the next target.',
			planRow: 'Retry {n}',
			planRange: '{low} – {high}',
			planJitterNote: 'Each row is the rounded nominal wait; the actual wait is randomized inside the jitter range.',
			planTotal: 'Nominal total {total}',
			planTruncated: '…{n} retries in total',
			moveUp: 'Move up',
			moveDown: 'Move down',
			remove: 'Remove',
			disable: 'disabled',
			breaker: 'Circuit breaker',
			breakerHint: 'Tracked per provider + model. Consecutive failures pause the target; shortening the lock duration immediately clamps active locks.',
			failureThreshold: 'Failure threshold',
			lockMinutes: 'Lock duration (minutes)',
			probeMode: 'Recovery when lock expires',
			probeModeSync: 'Probe synchronously before reuse (default)',
			probeModeBackground: 'Probe in background (zero wait for current request)',
			probeModeNone: 'Retry directly without probing',
			probeModeSyncHint: 'When the lock expires, the next request sends a tiny health check first; if it passes the target returns immediately, otherwise it locks again.',
			probeModeBackgroundHint: 'When the lock expires, the current request skips this target while a background check runs; the next request uses the result without slowing down the current turn.',
			probeModeNoneHint: 'Skips the health check and sends the next real request directly to this target.',
			advancedParams: 'Advanced parameters',
			advancedParamsHint: 'Probe timeout, maxTokens, test prompt, and state file path',
			probeTimeout: 'Probe timeout (ms)',
			probeMaxTokens: 'Probe maxTokens',
			probePrompt: 'Probe prompt',
			limits: 'Per-request budget',
			limitsHint: 'Accumulated across targets and retries; retry waits count toward the deadline. 0 means unlimited.',
			maxTotalMs: 'Total deadline (ms)',
			maxAttempts: 'Max upstream requests',
			live: 'Live state',
			liveHint: 'Synced every 4 seconds; probe or unlock any target immediately.',
			liveEmpty: 'No runtime state yet: the chain is empty or no target is enabled.',
			liveDisabled: 'The plugin is disabled; state may predate the switch.',
			liveUpdated: 'Updated {age} ago',
			liveFailureCount: '{n} consecutive',
			liveLockCount: '{n} lock(s)',
			liveRemaining: '{time} left',
			liveError: 'Cannot read runtime state: {message}',
			liveStateClosed: 'healthy',
			liveStateOpen: 'locked',
			liveStateHalfOpen: 'probe pending',
			liveStateProbing: 'probing',
			liveStateUnknown: 'unknown',
			liveProbe: 'Probe now',
			liveProbing: 'Probing…',
			liveUnlock: 'Unlock',
			liveUnlocking: 'Unlocking…',
			liveUnlockAll: 'Unlock all',
			liveProbeOk: 'Probe succeeded ({time}); target restored',
			liveProbeInconclusive: 'Probe inconclusive ({code}); released for real traffic',
			liveProbeFail: 'Probe failed ({code})',
			liveUnlocked: 'Unlocked',
			liveUnlockedAll: 'All targets unlocked',
			liveActionError: 'Action failed: {message}',
			jumpToConfig: 'Jump to config',
			stateFile: 'State file',
			stateFileHint: 'Stores breaker counters and timestamps only — never credentials.',
			toolCalls: 'Tool calls',
			retryMalformed: 'Retry tool calls with malformed model output',
			retryMalformedHint: 'Covers LLM output problems such as invalid tool-argument JSON, where replaying the whole request is safe. Real tool-execution failures (missing file, non-zero command) are not retried because they may have side effects.',
			save: 'Save',
			discard: 'Discard',
			unsaved: 'Unsaved changes',
			loading: 'Reading configuration…',
			catalogLoading: 'Reading the session model catalog…',
			catalogFailed: 'The model catalog failed to load, so provider / model cannot be chosen; saving stays disabled until it recovers.',
			catalogRetry: 'Reload catalog',
			catalogBlocked: 'The model catalog is not ready; saving is disabled.',
			selectPlaceholder: 'Select…',
			notInCatalog: '(not in catalog)',
			unavailable: 'This browser cannot read the host fallback configuration (dsh gives non-loopback clients a memory view only). No fields are shown, because plugin defaults are not the deployed truth; open Settings on 127.0.0.1 instead.',
			readOnly: 'The host configuration is read-only for this client: the values below are real, but cannot be edited here.',
			writeRefused: 'The host refused the write: nothing was saved.',
			invalid: 'Some fields are invalid; fix them before saving:',
			saved: 'Saved',
			errProvider: 'Target {n}: provider must not be empty',
			errModel: 'Target {n}: model must not be empty',
			errMaxRetries: 'Target {n}: retries must be an integer ≥ 0',
			errInitialDelay: 'Target {n}: first wait must be > 0',
			errMultiplier: 'Target {n}: multiplier must be > 1',
			errMaxDelay: 'Target {n}: wait cap must be ≥ the first wait',
			errJitter: 'Target {n}: jitter must be between 0 and 1',
			errSelf: 'Target {n}: provider must not equal the synthetic route',
			errDuplicate: 'Target {n}: duplicates an earlier target',
			errFailureThreshold: 'Failure threshold must be an integer ≥ 1',
			errLock: 'Lock duration must be > 0 minutes',
			errProbeTimeout: 'Probe timeout must be > 0',
			errProbeMaxTokens: 'Probe maxTokens must be an integer ≥ 1',
			errProbePrompt: 'Probe prompt must not be empty',
			errMaxTotalMs: 'Total deadline must be a number of ms ≥ 0',
			errMaxAttempts: 'Max upstream requests must be an integer ≥ 0',
			errProviderUnknown: 'Target {n}: provider is not in this session model catalog',
			errModelUnknown: 'Target {n}: model is not offered by that provider',
			errStateFile: 'State file path must not be empty',
			entryConfigure: 'Configure chain',
			entryActive: 'Active · {enabled}/{total} target(s) enabled',
			entryEmpty: 'Active · no targets yet',
			entryDisabled: 'Disabled · {total} target(s)',
			entryUnavailable: 'Open on 127.0.0.1 to view or edit',
			menuLabel: 'Model fallback',
			menuActive: '{enabled} target(s)',
			menuEmpty: 'Unconfigured',
			menuDisabled: 'Disabled',
		};

		/**
		 * Shared config-card kit (`cc*` classes) — the plugin-form layout vocabulary
		 * for settings pages, expressed only in `--dsw-alias-*` theme tokens.
		 *
		 * Provenance: grown inside dsh-compaction-control's card, promoted to the
		 * shared standard (WorkSpaces/ui-unification-plan-2026-10-26.md). This exact
		 * text is vendored into every hand-written client that renders a config
		 * card; `plugin-devkit/ui-kit/check.mjs` fails when a copy drifts. The
		 * injector is idempotent on the shared `data-plugin-css="dsh-ui-kit"` id, so
		 * the first client to boot owns the single <style> tag and the rest no-op —
		 * no plugin may grow a runtime dependency on another plugin's stylesheet.
		 *
		 * 0.6.2 更正：kit 原文两处 `--dsw-alias-label-error` 引用在 DSH 0.2.2 的两套主题里都不存在
		 * （对照宿主实际暴露的 440 个 token 核实），错误提示因此从未变红；这里改成
		 * `--dsw-alias-state-error-primary`。其它 vendored 了旧版 kit 的插件带着同一个 bug。
		 */
		const UI_KIT_CSS = [
			'.ccWrap{display:flex;flex-direction:column;gap:8px;padding:12px 0}',
			'.ccTitle{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500}',
			'.ccHint{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:1.5}',
			'.ccRow{display:flex;align-items:center;gap:10px}',
			'.ccLabel{color:var(--dsw-alias-label-secondary);flex:1;font-size:13px}',
			'.ccInput{border:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);height:32px;font:inherit;color:var(--dsw-alias-label-primary);border-radius:8px;padding:0 10px;width:104px;font-size:13px;font-variant-numeric:tabular-nums}',
			'.ccInput:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:none}',
			'.ccInputInvalid{border-color:var(--dsw-alias-state-error-primary)}',
			'.ccInputWide{width:170px}',
			'.ccReset{font:inherit;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border:none;padding:0;font-size:12px}',
			'.ccReset:hover:not(:disabled){color:var(--dsw-alias-label-primary)}',
			'.ccReset:disabled{cursor:default;opacity:.5}',
			'.ccError{color:var(--dsw-alias-state-error-primary);margin:0;font-size:12px}',
			'.ccReadonly{color:var(--dsw-alias-label-secondary);font-size:13px}',
			'.ccSelect{border:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);height:32px;font:inherit;color:var(--dsw-alias-label-primary);border-radius:8px;padding:0 8px;max-width:240px;font-size:13px;cursor:pointer}',
			'.ccSelect:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:none}',
			'.ccSelect:disabled{cursor:default;opacity:.6}',
			'.ccCheck{width:16px;height:16px;accent-color:var(--dsw-alias-brand-primary);cursor:pointer;flex:none;margin:0}',
			'.ccSubHint{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:1.5;padding-left:26px}',
			'.ccList{margin:0;padding-left:1.2em;max-height:9em;overflow:auto;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}',
			// 回退链是一张有序表，缩进让它读起来像“主模型之下的第 1、2、3 选择”，
			// 而不是一组与阈值平级的设置。
			'.ccChain{display:flex;flex-direction:column;gap:6px;border-left:2px solid var(--dsw-alias-border-l4);padding-left:10px;margin:4px 0}',
			'.ccChainRow{gap:8px}',
			'.ccChainIndex{color:var(--dsw-alias-label-tertiary);font-size:12px;min-width:14px}',
			'.ccChainValue{flex:1;font-size:13px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
		].join('');

		if (
			typeof document !== 'undefined' &&
			document.querySelector('style[data-plugin-css="dsh-ui-kit"]') === null
		) {
			const uiKitTag = document.createElement('style');
			uiKitTag.dataset.pluginCss = 'dsh-ui-kit';
			uiKitTag.textContent = UI_KIT_CSS;
			document.head.appendChild(uiKitTag);
		}

		// ── 本面板样式：单一层级、只宿主 token、无字面色值 ────────────────────────
		//
		// 0.6.2 重写。0.6.1「视觉层」的问题不是不好看，是几处盒模型根本没生效（全部实测）：
		//   · `.lfSection` 是 display:block → gap 无效、子元素 margin 全为 0，开关和输入框粘在一起；
		//   · `<input>` 是 content-box（宿主 reset 只覆盖了 select）→ width:100% + 内边距 + 描边
		//     比栅格单元格宽 22px，整张卡横向溢出、右缘被裁掉；
		//   · `.lfField` 是行内 label，「标签在上、输入框在下」只是 input 撑满后碰巧换行；
		//   · 开关关闭态的轨道色与卡片同色（bg-layer-3），暗色下看起来像个坏掉的复选框；
		//   · 共享 kit 的 `.ccError` 引用 `--dsw-alias-label-error`，这个 token 在 DSH 0.2.2
		//     的两套主题里都不存在（440 个 token 里没有），错误提示从未变红 —— 这里覆盖成
		//     `--dsw-alias-state-error-primary`，kit 本身按约定保持原样。
		const css = [
			'.ccWrap *,.ccWrap *::before,.ccWrap *::after{box-sizing:border-box}',
			'.ccWrap{gap:0;padding:14px 0 0}',
			'.ccWrap .ccHint{max-width:76ch}',
			'.ccWrap .ccSubHint{padding-left:44px;max-width:76ch}',
			// 头部：标题 + 唯一一个 route 胶囊；route 的解释挂在 title 上，不再单独占两行
			'.lfHead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
			'.lfHead .ccTitle{font-size:17px;font-weight:600;letter-spacing:.01em}',
			'.lfRoute{font-size:11px;font-weight:500;letter-spacing:.02em;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:2px 9px;font-variant-numeric:tabular-nums;cursor:help}',
			'.lfHint{margin:8px 0 0}',
			// 开关：尺寸对齐宿主 _switch_（36×20，无描边）；关闭态轨道 = 主标签色 12% 混色，
			// 浅色下是淡灰、暗色下自动变亮，不再依赖与卡片同色的 bg-layer-3
			'.ccWrap .ccCheck{appearance:none;-webkit-appearance:none;width:36px;height:20px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent);border:0;position:relative;transition:background .15s;flex:none;margin:0;cursor:pointer}',
			'.ccWrap .ccCheck::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:999px;background:var(--dsw-alias-switch-thumb);transition:transform .15s,background .15s}',
			'.ccWrap .ccCheck:checked{background:var(--dsw-alias-brand-primary)}',
			'.ccWrap .ccCheck:checked::after{transform:translateX(16px);background:var(--dsw-alias-label-primary-foreground)}',
			'.ccWrap .ccCheck:disabled{opacity:.45;cursor:default}',
			'.ccWrap .ccCheck:focus-visible{outline:2px solid var(--dsw-alias-link);outline-offset:2px}',
			// 开关行：开关 + 标签；副说明缩进到标签下方
			'.ccWrap .ccRow{display:flex;align-items:center;gap:10px}',
			'.ccWrap .ccLabel{font-size:13px;color:var(--dsw-alias-label-primary);flex:0 1 auto}',
			'.lfRow{display:flex;align-items:center;gap:12px;margin-top:14px;padding:12px 0;border-top:1px solid var(--dsw-alias-border-l2);border-bottom:1px solid var(--dsw-alias-border-l2)}',
			'.lfRowText{display:flex;flex-direction:column;gap:2px;min-width:0}',
			'.lfRowLabel{font-size:13px;color:var(--dsw-alias-label-primary)}',
			'.lfRowHint{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
			// 分区：真正的 flex column，gap 才会生效；所有分区共用同一套头部
			'.lfSection{display:flex;flex-direction:column;gap:12px;margin-top:28px}',
			'.lfSectionHead{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-bottom:8px;border-bottom:1px solid var(--dsw-alias-border-l2)}',
			'.lfSectionHead .ccTitle{font-size:14px;font-weight:600}',
			'.lfCount{font-size:11px;color:var(--dsw-alias-label-secondary);margin-left:auto;background:var(--dsw-alias-bg-layer-3);border-radius:999px;padding:2px 9px;font-variant-numeric:tabular-nums}',
			// 字段：显式 column
			'.lfField{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary);min-width:0}',
			'.lfField > span:first-child{font-weight:500}',
			'.lfFieldHint{font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}',
			'.lfFields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 16px}',
			'.lfFields5{grid-template-columns:repeat(5,minmax(0,1fr))}',
			// 窄面板（例如 1024 宽窗口）下 5 列数字栅格退成 3 列，而不是把输入框压到 100px
			'.lfTarget{container-type:inline-size;container-name:lfTarget}',
			'@container lfTarget (max-width:640px){.lfFields5{grid-template-columns:repeat(3,minmax(0,1fr))}}',
			// 输入框：对齐宿主设置页（32px、8px 圆角、l3 描边、layer-3 底色）
			'.ccWrap .ccInput,.ccWrap .ccSelect{height:32px;border:1px solid var(--dsw-alias-border-l3);background-color:var(--dsw-alias-bg-layer-3);border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;padding:0 10px;width:100%;max-width:none;min-width:0;font-variant-numeric:tabular-nums}',
			'.ccWrap .ccInput:hover:not(:disabled),.ccWrap .ccSelect:hover:not(:disabled){border-color:var(--dsw-alias-border-l4)}',
			'.ccWrap .ccInput:focus-visible,.ccWrap .ccSelect:focus-visible{border-color:var(--dsw-alias-link);outline:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-link) 22%,transparent)}',
			'.ccWrap .ccInput:disabled,.ccWrap .ccSelect:disabled{cursor:default;opacity:.6}',
			'.ccWrap .ccInputInvalid{border-color:var(--dsw-alias-state-error-primary);background-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-3))}',
			'.ccWrap .ccError{color:var(--dsw-alias-state-error-primary)}',
			'.ccWrap .ccSelect{appearance:none;-webkit-appearance:none;padding-right:30px;cursor:pointer}',
			'.lfSelectWrap{position:relative;display:flex;min-width:0}',
			'.lfSelectWrap::after{content:"";position:absolute;right:12px;top:50%;width:7px;height:7px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-70%) rotate(45deg);color:var(--dsw-alias-label-secondary);pointer-events:none}',
			'.lfSelectWrap:hover::after,.lfSelectWrap:focus-within::after{color:var(--dsw-alias-label-primary)}',
			// 按钮：幽灵按钮（kit 的 .ccReset 是纯文字）与主按钮
			'.ccWrap .ccReset{display:inline-flex;align-items:center;justify-content:center;height:28px;min-width:28px;padding:0 10px;border-radius:var(--dsw-radius-sm,8px);border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1;cursor:pointer;transition:background .12s,color .12s,border-color .12s}',
			'.ccWrap .ccReset:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}',
			'.ccWrap .ccReset:disabled{opacity:.35;cursor:default}',
			'.lfPrimary{font:inherit;font-size:13px;height:30px;padding:0 14px;border-radius:var(--dsw-radius-sm,8px);border:0;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted);cursor:pointer}',
			'.lfPrimary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}',
			'.lfPrimary:disabled{cursor:default;opacity:.5}',
			// 目标卡
			'.lfTarget{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border:1px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-settings-card-fill)}',
			'.lfTargetOff{opacity:.6;border-style:dashed}',
			'.lfTargetHead{display:flex;align-items:center;gap:8px}',
			'.ccWrap .ccChainIndex{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;min-width:22px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-size:11px;font-weight:600}',
			'.ccWrap .ccInput.lfLabelInput{flex:1;min-width:0;height:30px;font-weight:600;font-size:14px;padding:0 8px;background:transparent;border-color:transparent}',
			'.ccWrap .ccInput.lfLabelInput:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l2)}',
			'.ccWrap .ccInput.lfLabelInput:focus-visible{background:var(--dsw-alias-bg-layer-3);border-color:var(--dsw-alias-link)}',
			'.lfOffTag{font-size:11px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:1px 8px;white-space:nowrap}',
			'.lfFoot{display:flex;align-items:center;gap:10px;padding-top:10px;border-top:1px dashed var(--dsw-alias-border-l2)}',
			'.lfSummary{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}',
			// 运行状态表
			'.lfLiveRows{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);overflow:hidden}',
			'.lfLiveRow{display:flex;flex-direction:column;gap:4px;padding:9px 12px;font-size:12px}',
			'.lfLiveRow+.lfLiveRow{border-top:1px solid var(--dsw-alias-border-l1)}',
			'.lfLiveRow:hover{background:var(--dsw-alias-interactive-bg-hover)}',
			'.lfLiveRowMain{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}',
			'.lfLiveName{color:var(--dsw-alias-label-primary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			'.lfLiveDetail{color:var(--dsw-alias-label-secondary);white-space:nowrap}',
			'.lfLiveState{font-size:11px;font-weight:500;border-radius:999px;padding:1px 8px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary);white-space:nowrap}',
			'.lfLiveCounts{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap}',
			'.lfLiveActions{display:flex;align-items:center;gap:6px;margin-left:auto;flex:none}',
			'.ccWrap .ccReset.lfLiveBtn{height:24px;min-width:0;padding:0 8px;font-size:11px}',
			'.lfLiveFeedback{font-size:11px;line-height:1.4;padding-left:16px;color:var(--dsw-alias-label-secondary)}',
			'.lfLiveFeedbackOk{color:var(--dsw-alias-state-success-primary)}',
			'.lfLiveFeedbackWarn{color:var(--dsw-alias-state-warn-primary)}',
			'.lfLiveFeedbackErr{color:var(--dsw-alias-state-error-primary)}',
			'.lfLiveDot{width:8px;height:8px;border-radius:999px;flex:none;background:var(--dsw-alias-label-tertiary)}',
			'.lfLiveDotClosed{background:var(--dsw-alias-state-success-primary)}',
			'.lfLiveDotHalfOpen,.lfLiveDotProbing{background:var(--dsw-alias-state-warn-primary)}',
			'.lfLiveDotOpen{background:var(--dsw-alias-state-error-primary)}',
			'.lfLiveDotClosed + .lfLiveName + .lfLiveState{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent)}',
			'.lfLiveDotHalfOpen + .lfLiveName + .lfLiveState,.lfLiveDotProbing + .lfLiveName + .lfLiveState{color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent)}',
			'.lfLiveDotOpen + .lfLiveName + .lfLiveState{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent)}',
			// 折叠高级参数
			'.lfDisclosure{border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-settings-card-fill);overflow:hidden}',
			'.lfDisclosureHead{width:100%;display:flex;align-items:center;gap:8px;padding:9px 12px;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-weight:500;cursor:pointer;text-align:left}',
			'.lfDisclosureHead:hover{background:var(--dsw-alias-interactive-bg-hover)}',
			'.lfDisclosureSub{color:var(--dsw-alias-label-tertiary);font-weight:400;font-size:11px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			'.lfDisclosureCaret{width:6px;height:6px;border-right:1.5px solid var(--dsw-alias-label-secondary);border-bottom:1.5px solid var(--dsw-alias-label-secondary);transform:rotate(-45deg);transition:transform .15s;flex:none}',
			'.lfDisclosureCaretOpen{transform:rotate(45deg)}',
			'.lfDisclosureBody{display:flex;flex-direction:column;gap:12px;padding:10px 12px 12px;border-top:1px solid var(--dsw-alias-border-l1)}',
			// 插件详情页顶部的「跳到配置」快捷按钮
			'.lfJumpBtn{display:inline-flex;align-items:center;justify-content:center;height:28px;padding:0 12px;border-radius:var(--dsw-radius-sm,8px);border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1;cursor:pointer;white-space:nowrap}',
			'.lfJumpBtn:hover{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l3)}',
			// 重试计划提示面板（视口定位，设置页滚动/遮挡都压不住它）
			'.lfTipWrap{position:relative;display:inline-flex}',
			'.lfTipPanel{position:fixed;z-index:200;box-sizing:border-box;width:260px;max-height:340px;overflow:auto;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l2);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);border-radius:10px;padding:10px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary);text-align:left}',
			'.lfTipTitle{margin:0 0 2px;color:var(--dsw-alias-label-primary);font-size:12px;font-weight:500}',
			'.lfTipSub{margin:0 0 6px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.5}',
			'.lfTipRow{display:flex;align-items:baseline;justify-content:space-between;gap:16px;font-variant-numeric:tabular-nums}',
			'.lfTipVal{color:var(--dsw-alias-label-primary)}',
			'.lfTipFoot{margin:6px 0 0;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.5}',
			// 错误清单
			'.lfErrors{display:flex;flex-direction:column;gap:6px;margin-top:20px}',
			// 底部操作栏：sticky —— 改第 1 条目标时不用滚 1500px 去找「保存」
			'.lfBar{position:sticky;bottom:0;z-index:5;display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:20px;padding:12px 0 6px;border-top:1px solid var(--dsw-alias-border-l2);background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 90%,transparent);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}',
			// 「设置 → 模型」底部轻量导流卡：前缀独立，不碰同页其它插件的 .ccWrap
			'.lfEntryCard{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:14px;padding:14px 16px;border:1px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-settings-card-fill)}',
			'.lfEntryBody{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}',
			'.lfEntryHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
			'.lfEntryTitle{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);line-height:20px}',
			'.lfEntryMeta{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
			'.lfEntryBtn{flex:none;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}',
			// 模型选择器下拉菜单底部的轻量入口：对齐原生 .cell（32px、8px 水平内边距、13px）
			'.lfMenuWrap{margin-top:4px;padding-top:4px;border-top:1px solid var(--dsw-alias-border-l1)}',
			'.lfMenuRow{box-sizing:border-box;width:100%;height:32px;padding:0 8px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;display:flex;align-items:center;gap:6px;cursor:pointer;text-align:left}',
			'.lfMenuRow:hover,.lfMenuRow:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}',
			'.lfMenuLabel{white-space:nowrap;flex:none}',
			'.lfMenuStatus{flex:auto;min-width:0;text-align:right;font-size:12px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			'.lfMenuChevron{flex:none;width:6px;height:6px;border-top:1.5px solid var(--dsw-alias-label-tertiary);border-right:1.5px solid var(--dsw-alias-label-tertiary);transform:rotate(45deg);margin-right:2px}',
		].join('');

		if (
			typeof document !== 'undefined' &&
			document.querySelector('style[data-plugin-css="dsh-llm-resilience"]') === null
		) {
			const tag = document.createElement('style');
			tag.dataset.plugin = 'dsh-llm-resilience';
			tag.dataset.pluginCss = 'dsh-llm-resilience';
			tag.textContent = css;
			document.head.appendChild(tag);
		}

		// ── 纯函数：与 host 侧 lib/policy.js 同一套公式 ──────────────────────
		// 这段文件被原样下发，不能 import；`test/client.test.js` 用 policy.js 的
		// nominalSchedule 钉住这里的计算，任何一边改了公式都会失败。

		/** 与 lib/effort.js 的 CANONICAL_EFFORTS 对齐；测试会钉住这份副本。 */
		const AUTO_EFFORT = 'auto';
		const EFFORT_LEVELS = Object.freeze([
			['off', 'Off'],
			['minimal', 'Minimal'],
			['low', 'Low'],
			['medium', 'Medium'],
			['high', 'High'],
			['xhigh', 'Xhigh'],
			['max', 'Max'],
		]);

		const DEFAULTS = Object.freeze({
			reasoningEffort: AUTO_EFFORT,
			maxRetries: 5,
			initialDelayMs: 1500,
			multiplier: 2,
			maxDelayMs: 20000,
			jitterRatio: 0.3,
			failureThreshold: 5,
			lockMs: 3600000,
			probeTimeoutMs: 10000,
			probeMaxTokens: 256,
			probePrompt: 'ping',
			probeBackground: false,
			maxTotalMs: 600000,
			maxAttempts: 50,
			stateFile: '$DSH_HOME/storages/llm-resilience/state.json',
		});

		/** 预览最多渲染多少行；超出部分只显示总数，避免一个巨大的数字卡住页面。 */
		const PREVIEW_LIMIT = 50;

		/** 把毫秒格式化成紧凑的可读时长；保留到 0.1s / 0.1min。 */
		function formatMs(ms) {
			const value = Number(ms);
			if (!Number.isFinite(value) || value < 0) return '—';
			if (value < 1000) return `${Math.round(value)}ms`;
			if (value < 60000) {
				const seconds = Math.round(value / 100) / 10;
				return `${seconds}s`;
			}
			const minutes = Math.round(value / 6000) / 10;
			return `${minutes}min`;
		}

		/** 运行状态的“多久之前”；只用于粗粒度新鲜度，不做倒计时。 */
		function formatAge(ms) {
			const value = Number(ms);
			if (!Number.isFinite(value) || value < 0) return '—';
			if (value < 1000) return '<1s';
			if (value < 60000) return `${Math.round(value / 1000)}s`;
			return `${Math.round(value / 60000)}min`;
		}

		const LIVE_STATE_KEYS = Object.freeze({
			closed: 'liveStateClosed',
			open: 'liveStateOpen',
			'half-open': 'liveStateHalfOpen',
			probing: 'liveStateProbing',
		});

		function liveDotClass(state) {
			if (state === 'closed') return 'lfLiveDot lfLiveDotClosed';
			if (state === 'open') return 'lfLiveDot lfLiveDotOpen';
			if (state === 'half-open') return 'lfLiveDot lfLiveDotHalfOpen';
			if (state === 'probing') return 'lfLiveDot lfLiveDotProbing';
			return 'lfLiveDot';
		}

		function textOr(value, fallback) {
			return value === undefined || value === null ? String(fallback) : String(value);
		}

		/**
		 * 一个 target 可选的思考强度。
		 *
		 * 先列目标模型在会话目录里声明的档位，再补标准档位（允许用户表达
		 * 「我要 max」，由适配器就近映射）；当前配置里的自定义值即使不在
		 * 目录里也保留，避免打开设置页就把它悄悄改掉。
		 */
		function reasoningChoices(model, current) {
			const choices = [];
			const seen = new Set([AUTO_EFFORT]);
			const add = (id, name) => {
				if (typeof id !== 'string' || id === '' || seen.has(id)) return;
				seen.add(id);
				choices.push({ id, name: typeof name === 'string' && name !== '' ? name : id });
			};
			for (const effort of Array.isArray(model?.reasoning?.efforts) ? model.reasoning.efforts : []) {
				add(effort?.id, effort?.name);
			}
			for (const [id, name] of EFFORT_LEVELS) add(id, name);
			if (typeof current === 'string' && current !== '' && !seen.has(current)) {
				add(current, `${current} (custom)`);
			}
			return choices;
		}

		/** 解析草稿里的数字：空串/非法值回落到 fallback，供预览安全降级。 */
		function numberOr(text, fallback) {
			const value = Number(text);
			return text === '' || Number.isFinite(value) ? (text === '' ? fallback : value) : fallback;
		}

		/**
		 * 一个 target 的重试计划（名义值 + 抖动区间）。
		 *
		 * 公式与 host 侧一致：先 `round(initial * multiplier^(n-1))`，再夹到
		 * maxDelayMs；抖动区间两端四舍五入，上端同样夹到 maxDelayMs。
		 *
		 * @param target - 草稿或配置里的 target（数字可以是字符串）。
		 * @returns `{ rows, totalMs, retries, truncated }`。
		 */
		function retryPlanRows(target) {
			const retries = Math.max(
				0,
				Math.floor(numberOr(target?.maxRetries, DEFAULTS.maxRetries)),
			);
			const initial = Math.max(1, numberOr(target?.initialDelayMs, DEFAULTS.initialDelayMs));
			const multiplier = Math.max(1.01, numberOr(target?.multiplier, DEFAULTS.multiplier));
			const maxDelay = Math.max(initial, numberOr(target?.maxDelayMs, DEFAULTS.maxDelayMs));
			const jitter = Math.min(1, Math.max(0, numberOr(target?.jitterRatio, DEFAULTS.jitterRatio)));

			const rows = [];
			let totalMs = 0;
			const shown = Math.min(retries, PREVIEW_LIMIT);
			for (let index = 0; index < shown; index += 1) {
				const nominalMs = Math.min(Math.round(initial * multiplier ** index), maxDelay);
				totalMs += nominalMs;
				rows.push({
					attempt: index + 1,
					nominalMs,
					lowMs: Math.round(nominalMs * (1 - jitter)),
					highMs: Math.min(Math.round(nominalMs * (1 + jitter)), maxDelay),
				});
			}
			return { rows, retries, totalMs, truncated: retries > shown };
		}

		/** 配置值 → 可编辑草稿（数字一律变成字符串，便于输入中间态）。 */
		function configDraft(value) {
			const resolved = value ?? {};
			const breaker = resolved.breaker ?? {};
			const probe = breaker.probe ?? {};
			const lockMs =
				Number.isFinite(Number(breaker.lockMs)) && Number(breaker.lockMs) > 0
					? Number(breaker.lockMs)
					: DEFAULTS.lockMs;
			return {
				enabled: resolved.enabled !== false,
				targets: (Array.isArray(resolved.targets) ? resolved.targets : []).map((target) => ({
					enabled: target?.enabled !== false,
					provider: target?.provider ?? '',
					model: target?.model ?? '',
					label: target?.label ?? '',
					reasoningEffort:
						typeof target?.reasoningEffort === 'string' && target.reasoningEffort !== ''
							? target.reasoningEffort
							: DEFAULTS.reasoningEffort,
					maxRetries: textOr(target?.maxRetries, DEFAULTS.maxRetries),
					initialDelayMs: textOr(target?.initialDelayMs, DEFAULTS.initialDelayMs),
					multiplier: textOr(target?.multiplier, DEFAULTS.multiplier),
					maxDelayMs: textOr(target?.maxDelayMs, DEFAULTS.maxDelayMs),
					jitterRatio: textOr(target?.jitterRatio, DEFAULTS.jitterRatio),
				})),
				failureThreshold: textOr(breaker.failureThreshold, DEFAULTS.failureThreshold),
				lockMinutes: textOr(Math.round(lockMs / 6000) / 10, DEFAULTS.lockMs / 60000),
				probeEnabled: probe.enabled !== false,
				probeBackground: probe.background === true,
				probeTimeoutMs: textOr(probe.timeoutMs, DEFAULTS.probeTimeoutMs),
				probeMaxTokens: textOr(probe.maxTokens, DEFAULTS.probeMaxTokens),
				probePrompt: probe.prompt ?? DEFAULTS.probePrompt,
				maxTotalMs: textOr(resolved.limits?.maxTotalMs, DEFAULTS.maxTotalMs),
				maxAttempts: textOr(resolved.limits?.maxAttempts, DEFAULTS.maxAttempts),
				stateFile: breaker.stateFile ?? DEFAULTS.stateFile,
				retryMalformed: resolved.toolCalls?.retryMalformed !== false,
			};
		}

		/** 两个布尔开关收口成一个三态恢复模式：sync / background / none。 */
		function probeModeOf(draft) {
			if (!draft?.probeEnabled) return 'none';
			return draft.probeBackground === true ? 'background' : 'sync';
		}

		function applyProbeMode(mode) {
			if (mode === 'none') return { probeEnabled: false, probeBackground: false };
			if (mode === 'background') return { probeEnabled: true, probeBackground: true };
			return { probeEnabled: true, probeBackground: false };
		}

		/** 草稿 → 写回配置的 target；数值已通过校验，这里直接 Number()。 */
		function storedTarget(target) {
			return {
				enabled: target.enabled !== false,
				provider: target.provider.trim(),
				model: target.model.trim(),
				label: target.label.trim(),
				reasoningEffort: String(target.reasoningEffort ?? '').trim() || DEFAULTS.reasoningEffort,
				maxRetries: Number(target.maxRetries),
				initialDelayMs: Number(target.initialDelayMs),
				multiplier: Number(target.multiplier),
				maxDelayMs: Number(target.maxDelayMs),
				jitterRatio: Number(target.jitterRatio),
			};
		}

		function defaultTarget() {
			return {
				enabled: true,
				provider: '',
				model: '',
				label: '',
				reasoningEffort: DEFAULTS.reasoningEffort,
				maxRetries: String(DEFAULTS.maxRetries),
				initialDelayMs: String(DEFAULTS.initialDelayMs),
				multiplier: String(DEFAULTS.multiplier),
				maxDelayMs: String(DEFAULTS.maxDelayMs),
				jitterRatio: String(DEFAULTS.jitterRatio),
			};
		}

		/** 会话模型目录 → `Map<provider, Set<model>>`；目录没拿到时不返回索引。 */
		function catalogIndex(catalog) {
			const providers = new Map();
			for (const group of Array.isArray(catalog?.groups) ? catalog.groups : []) {
				if (typeof group?.id !== 'string' || group.id === '') continue;
				providers.set(
					group.id,
					new Set(
						(Array.isArray(group.models) ? group.models : [])
							.map((model) => model?.id)
							.filter((id) => typeof id === 'string' && id !== ''),
					),
				);
			}
			return providers;
		}

		/**
		 * 校验整张草稿。
		 *
		 * 只校验**启用**的 target 的 provider/model（禁用条目可以暂时留空，稍后再补）；
		 * 数值字段对所有条目都校验，因为写回时它们必须是合法数字。返回翻译键 + 参数，
		 * 由卡片按当前语言渲染。传入 `catalog` 时，provider/model 必须真实存在于会话
		 * 模型目录中，防止手填出无法使用的路由。
		 *
		 * @returns `[{ key, params }]`。
		 */
		function validateDraft(draft, route, catalog) {
			const errors = [];
			const seen = new Set();
			const known = catalog === undefined || catalog === null ? undefined : catalogIndex(catalog);
			draft.targets.forEach((target, index) => {
				const n = index + 1;
				const provider = target.provider.trim();
				const model = target.model.trim();
				if (target.enabled !== false) {
					if (provider === '') errors.push({ key: 'errProvider', params: { n } });
					if (model === '') errors.push({ key: 'errModel', params: { n } });
					if (provider === route) errors.push({ key: 'errSelf', params: { n } });
					if (known !== undefined && provider !== '' && provider !== route && !known.has(provider)) {
						errors.push({ key: 'errProviderUnknown', params: { n } });
					}
					if (
						known !== undefined &&
						provider !== '' &&
						provider !== route &&
						known.has(provider) &&
						model !== '' &&
						!known.get(provider).has(model)
					) {
						errors.push({ key: 'errModelUnknown', params: { n } });
					}
					const key = `${provider}\u0000${model}`;
					if (seen.has(key)) errors.push({ key: 'errDuplicate', params: { n } });
					seen.add(key);
				}

				const maxRetries = Number(target.maxRetries);
				if (target.maxRetries === '' || !Number.isSafeInteger(maxRetries) || maxRetries < 0) {
					errors.push({ key: 'errMaxRetries', params: { n } });
				}
				const initial = Number(target.initialDelayMs);
				if (target.initialDelayMs === '' || !Number.isFinite(initial) || initial <= 0) {
					errors.push({ key: 'errInitialDelay', params: { n } });
				}
				const multiplier = Number(target.multiplier);
				if (target.multiplier === '' || !Number.isFinite(multiplier) || multiplier <= 1) {
					errors.push({ key: 'errMultiplier', params: { n } });
				}
				const maxDelay = Number(target.maxDelayMs);
				if (target.maxDelayMs === '' || !Number.isFinite(maxDelay) || maxDelay < initial) {
					errors.push({ key: 'errMaxDelay', params: { n } });
				}
				const jitter = Number(target.jitterRatio);
				if (target.jitterRatio === '' || !Number.isFinite(jitter) || jitter < 0 || jitter > 1) {
					errors.push({ key: 'errJitter', params: { n } });
				}
			});

			const threshold = Number(draft.failureThreshold);
			if (draft.failureThreshold === '' || !Number.isSafeInteger(threshold) || threshold < 1) {
				errors.push({ key: 'errFailureThreshold' });
			}
			const lock = Number(draft.lockMinutes);
			if (draft.lockMinutes === '' || !Number.isFinite(lock) || lock <= 0) {
				errors.push({ key: 'errLock' });
			}
			const probeTimeout = Number(draft.probeTimeoutMs);
			if (draft.probeTimeoutMs === '' || !Number.isFinite(probeTimeout) || probeTimeout <= 0) {
				errors.push({ key: 'errProbeTimeout' });
			}
			const probeMaxTokens = Number(draft.probeMaxTokens);
			if (draft.probeMaxTokens === '' || !Number.isSafeInteger(probeMaxTokens) || probeMaxTokens < 1) {
				errors.push({ key: 'errProbeMaxTokens' });
			}
			if (draft.probePrompt.trim() === '') errors.push({ key: 'errProbePrompt' });
			const maxTotalMs = Number(draft.maxTotalMs);
			if (draft.maxTotalMs === '' || !Number.isFinite(maxTotalMs) || maxTotalMs < 0) {
				errors.push({ key: 'errMaxTotalMs' });
			}
			const maxAttempts = Number(draft.maxAttempts);
			if (draft.maxAttempts === '' || !Number.isSafeInteger(maxAttempts) || maxAttempts < 0) {
				errors.push({ key: 'errMaxAttempts' });
			}
			if (draft.stateFile.trim() === '') errors.push({ key: 'errStateFile' });

			return errors;
		}

		/** 草稿 → 一次写入的全部 ops（一个 revision、一次原子提交）。 */
		function buildOps(draft) {
			return [
				{ op: 'set', path: ['enabled'], value: draft.enabled },
				{ op: 'set', path: ['targets'], value: draft.targets.map(storedTarget) },
				{
					op: 'set',
					path: ['breaker'],
					value: {
						failureThreshold: Number(draft.failureThreshold),
						lockMs: Math.round(Number(draft.lockMinutes) * 60000),
						probe: {
							enabled: draft.probeEnabled,
							background: draft.probeBackground,
							timeoutMs: Number(draft.probeTimeoutMs),
							maxTokens: Number(draft.probeMaxTokens),
							prompt: draft.probePrompt,
						},
						stateFile: draft.stateFile.trim(),
					},
				},
				{
					op: 'set',
					path: ['limits'],
					value: {
						maxTotalMs: Number(draft.maxTotalMs),
						maxAttempts: Number(draft.maxAttempts),
					},
				},
				{
					op: 'set',
					path: ['toolCalls'],
					value: { retryMalformed: draft.retryMalformed },
				},
			];
		}

		function moveIn(entries, index, delta) {
			const next = [...entries];
			const [moved] = next.splice(index, 1);
			next.splice(index + delta, 0, moved);
			return next;
		}

		// ── 组件 ──────────────────────────────────────────────────────────────

		/** 一行一次重试；悬停/聚焦/点击展开。 */
		function PlanTip(props) {
			const { target, t } = props;
			const [open, setOpen] = react.useState(false);
			const [anchor, setAnchor] = react.useState(null);
			const plan = retryPlanRows(target);
			const range = plan.rows.length > 0 && Number(target.jitterRatio) > 0;
			const panelWidth = 260;

			/**
			 * 用视口坐标而不是父元素的 absolute 定位：设置弹窗会滚动、也会把
			 * 后一个 section 画在前面，absolute 面板会被裁掉或压在字下面。
			 * 下方空间不够时翻到按钮上方。
			 */
			const show = (element) => {
				if (element === null || typeof element === 'undefined' || typeof window === 'undefined') {
					setOpen(true);
					return;
				}
				const rect = element.getBoundingClientRect();
				const spaceBelow = window.innerHeight - rect.bottom - 12;
				const spaceAbove = rect.top - 12;
				const above = spaceBelow < 240 && spaceAbove > spaceBelow;
				setAnchor({
					left: Math.max(8, Math.min(rect.left, window.innerWidth - panelWidth - 8)),
					top: above ? undefined : rect.bottom + 6,
					bottom: above ? window.innerHeight - rect.top + 6 : undefined,
					maxHeight: Math.max(120, Math.min(340, above ? spaceAbove : spaceBelow)),
				});
				setOpen(true);
			};
			const hide = () => {
				setOpen(false);
				setAnchor(null);
			};

			return jsx.jsxs('span', {
				className: 'lfTipWrap',
				onMouseEnter: (event) => show(event.currentTarget),
				onMouseLeave: hide,
				onFocus: (event) => show(event.currentTarget),
				onBlur: (event) => {
					if (!event.currentTarget.contains(event.relatedTarget)) hide();
				},
				children: [
					jsx.jsx('button', {
						type: 'button',
						className: 'ccReset',
						'aria-expanded': open,
						onClick: (event) => (open ? hide() : show(event.currentTarget)),
						children: t('plan'),
					}),
					open
						? jsx.jsxs('div', {
								className: 'lfTipPanel',
								role: 'tooltip',
								style:
									anchor === null
										? undefined
										: {
												left: anchor.left,
												top: anchor.top,
												bottom: anchor.bottom,
												maxHeight: anchor.maxHeight,
											},
								children: [
									jsx.jsx('p', { className: 'lfTipTitle', children: t('planTitle') }),
									plan.rows.length === 0
										? jsx.jsx('p', { className: 'lfTipSub', children: t('planNone') })
										: jsx.jsxs('p', {
												className: 'lfTipSub',
												children: t('planSub', { n: plan.retries }),
											}),
									...plan.rows.map((row) =>
										jsx.jsxs(
											'div',
											{
												className: 'lfTipRow',
												children: [
													jsx.jsx('span', { children: t('planRow', { n: row.attempt }) }),
													jsx.jsx('span', {
														className: 'lfTipVal',
														children: range
															? t('planRange', {
																	low: formatMs(row.lowMs),
																	high: formatMs(row.highMs),
																})
															: formatMs(row.nominalMs),
													}),
												],
											},
											row.attempt,
										),
									),
									plan.truncated
										? jsx.jsx('p', {
												className: 'lfTipFoot',
												children: t('planTruncated', { n: plan.retries }),
											})
										: null,
									plan.rows.length === 0
										? null
										: plan.truncated
											? null
											: jsx.jsx('p', {
													className: 'lfTipFoot',
													children: [
														t('planTotal', { total: formatMs(plan.totalMs) }),
														range ? ` · ${t('planJitterNote')}` : '',
													].join(''),
												}),
								],
							})
						: null,
				],
			});
		}

		/**
		 * 一个下拉框：原生 <select> 外包一层，箭头由 .lfSelectWrap::after 用 currentColor 画，
		 * 不依赖系统控件外观，也不在 data-URI 里写死颜色（浅色主题下照样可读）。
		 */
		function SelectBox(props) {
			return jsx.jsx('span', {
				className: 'lfSelectWrap',
				children: jsx.jsxs('select', props),
			});
		}

		/** 一个数值字段：小标签 + 输入框（+ 可选的换算提示，例如 600000 → ≈ 10min）。 */
		function Field(props) {
			const { label, value, invalid, disabled, wide, onChange, hint } = props;
			return jsx.jsxs('label', {
				className: wide ? 'lfField lfFieldWide' : 'lfField',
				children: [
					jsx.jsx('span', { children: label }),
					jsx.jsx('input', {
						className: invalid ? 'ccInput ccInputInvalid' : 'ccInput',
						inputMode: 'decimal',
						value,
						disabled,
						'aria-label': label,
						onChange: (event) => onChange(event.target.value),
					}),
					hint ? jsx.jsx('span', { className: 'lfFieldHint', children: hint }) : null,
				],
			});
		}

		/** 毫秒字段的换算提示：合法且 >0 时给 `≈ 1.5s`；0 表示「不限制」，不值得提示。 */
		function msHint(text) {
			const value = Number(text);
			if (text === '' || !Number.isFinite(value) || value <= 0) return undefined;
			return `≈ ${formatMs(value)}`;
		}

		/** 一个 target 的编辑块。 */
		function TargetRow(props) {
			const {
				target,
				index,
				total,
				t,
				disabled,
				providerChoices,
				modelChoicesOf,
				choicesDisabled,
				onEdit,
				onMove,
				onRemove,
			} = props;
			const modelChoices = modelChoicesOf(target.provider);
			const knownModel = modelChoices.some((choice) => choice.id === target.model);
			const knownProvider = providerChoices.some((choice) => choice.id === target.provider);
			const effortChoices = reasoningChoices(
				modelChoices.find((choice) => choice.id === target.model),
				target.reasoningEffort,
			);
			const plan = retryPlanRows(target);
			const summary = plan.rows.slice(0, 4).map((row) => formatMs(row.nominalMs)).join(' → ');
			const off = target.enabled === false;

			return jsx.jsxs('div', {
				className: off ? 'lfTarget lfTargetOff' : 'lfTarget',
				children: [
					jsx.jsxs('div', {
						className: 'lfTargetHead',
						children: [
							jsx.jsx('span', { className: 'ccChainIndex', children: String(index + 1) }),
							jsx.jsx('input', {
								type: 'checkbox',
								className: 'ccCheck',
								checked: !off,
								disabled,
								'aria-label': t('enableTarget'),
								onChange: (event) => onEdit({ enabled: event.target.checked }),
							}),
							jsx.jsx('input', {
								className: 'ccInput lfLabelInput',
								value: target.label,
								disabled,
								placeholder: t('labelPlaceholder'),
								'aria-label': t('labelPlaceholder'),
								onChange: (event) => onEdit({ label: event.target.value }),
							}),
							off ? jsx.jsx('span', { className: 'lfOffTag', children: t('disable') }) : null,
							jsx.jsx('button', {
								type: 'button',
								className: 'ccReset',
								disabled: disabled || index === 0,
								'aria-label': t('moveUp'),
								onClick: () => onMove(-1),
								children: '↑',
							}),
							jsx.jsx('button', {
								type: 'button',
								className: 'ccReset',
								disabled: disabled || index === total - 1,
								'aria-label': t('moveDown'),
								onClick: () => onMove(1),
								children: '↓',
							}),
							jsx.jsx('button', {
								type: 'button',
								className: 'ccReset',
								disabled,
								onClick: onRemove,
								children: t('remove'),
							}),
						],
					}),
					jsx.jsxs('div', {
						className: 'lfFields',
						children: [
							jsx.jsxs('label', {
								className: 'lfField lfFieldWide',
								children: [
									jsx.jsx('span', { children: t('provider') }),
									jsx.jsxs(SelectBox, {
										className:
											knownProvider || target.provider === ''
												? 'ccSelect lfSelect'
												: 'ccSelect lfSelect ccInputInvalid',
										value: target.provider,
										disabled: disabled || choicesDisabled,
										'aria-label': t('provider'),
										onChange: (event) => onEdit({ provider: event.target.value }),
										children: [
											target.provider === ''
												? jsx.jsx('option', {
														value: '',
														children: t('selectPlaceholder'),
													})
												: null,
											knownProvider || target.provider === ''
												? null
												: jsx.jsx('option', {
														value: target.provider,
														children: `${target.provider} ${t('notInCatalog')}`,
													}),
											...providerChoices.map((choice) =>
												jsx.jsx(
													'option',
													{ value: choice.id, children: choice.name },
													choice.id,
												),
											),
										],
									}),
								],
							}),
							jsx.jsxs('label', {
								className: 'lfField lfFieldWide',
								children: [
									jsx.jsx('span', { children: t('model') }),
									jsx.jsxs(SelectBox, {
										className:
											knownModel || target.model === ''
												? 'ccSelect lfSelect'
												: 'ccSelect lfSelect ccInputInvalid',
										value: target.model,
										disabled:
											disabled ||
											choicesDisabled ||
											target.provider === '' ||
											modelChoices.length === 0,
										'aria-label': t('model'),
										onChange: (event) => onEdit({ model: event.target.value }),
										children: [
											target.model === ''
												? jsx.jsx('option', {
														value: '',
														children: t('selectPlaceholder'),
													})
												: null,
											knownModel || target.model === ''
												? null
												: jsx.jsx('option', {
														value: target.model,
														children: `${target.model} ${t('notInCatalog')}`,
													}),
											...modelChoices.map((choice) =>
												jsx.jsx(
													'option',
													{ value: choice.id, children: choice.name },
													choice.id,
												),
											),
										],
									}),
								],
							}),
							jsx.jsxs('label', {
								className: 'lfField lfFieldWide',
								children: [
									jsx.jsx('span', { children: t('reasoningEffort') }),
									jsx.jsxs(SelectBox, {
										className: 'ccSelect lfSelect',
										value: target.reasoningEffort ?? AUTO_EFFORT,
										disabled,
										'aria-label': t('reasoningEffort'),
										onChange: (event) => onEdit({ reasoningEffort: event.target.value }),
										children: [
											jsx.jsx('option', {
												value: AUTO_EFFORT,
												children: t('effortAuto'),
											}),
											...effortChoices.map((choice) =>
												jsx.jsx(
													'option',
													{ value: choice.id, children: choice.name },
													choice.id,
												),
											),
										],
									}),
								],
							}),
						],
					}),
					jsx.jsxs('div', {
						className: 'lfFields lfFields5',
						children: [
							jsx.jsx(Field, {
								label: t('maxRetries'),
								value: target.maxRetries,
								disabled,
								invalid:
									target.maxRetries === '' ||
									!Number.isSafeInteger(Number(target.maxRetries)) ||
									Number(target.maxRetries) < 0,
								onChange: (value) => onEdit({ maxRetries: value }),
							}),
							jsx.jsx(Field, {
								label: t('initialDelay'),
								value: target.initialDelayMs,
								disabled,
								invalid: !(Number(target.initialDelayMs) > 0),
								onChange: (value) => onEdit({ initialDelayMs: value }),
							}),
							jsx.jsx(Field, {
								label: t('multiplier'),
								value: target.multiplier,
								disabled,
								invalid: !(Number(target.multiplier) > 1),
								onChange: (value) => onEdit({ multiplier: value }),
							}),
							jsx.jsx(Field, {
								label: t('maxDelay'),
								value: target.maxDelayMs,
								disabled,
								invalid: target.maxDelayMs === '' || !(Number(target.maxDelayMs) >= Number(target.initialDelayMs)),
								onChange: (value) => onEdit({ maxDelayMs: value }),
							}),
							jsx.jsx(Field, {
								label: t('jitter'),
								value: target.jitterRatio,
								disabled,
								invalid:
									target.jitterRatio === '' ||
									!(Number(target.jitterRatio) >= 0 && Number(target.jitterRatio) <= 1),
								onChange: (value) => onEdit({ jitterRatio: value }),
							}),
						],
					}),
					jsx.jsxs('div', {
						className: 'lfFoot',
						children: [
							jsx.jsx(PlanTip, { target, t }),
							jsx.jsx('span', {
								className: 'lfSummary',
								children:
									plan.rows.length === 0
										? t('planNone')
										: `${summary}${plan.rows.length > 4 ? ' → …' : ''}`,
							}),
						],
					}),
				],
			});
		}

		/**
		 * 轮询主机的 settings.describe，取本插件命名空间的 runtime 字段。
		 *
		 * 熔断状态写在 volatile 单元格里，不产生 settings/document-updated 事件，
		 * 所以不能等配置表单的推送，只能按固定间隔重新 describe。
		 */
		async function postControl(path, payload) {
			const response = await fetch(path, {
				method: 'POST',
				credentials: 'same-origin',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(payload),
			});
			let data = null;
			try {
				data = await response.json();
			} catch {
				data = null;
			}
			if (!response.ok || !data?.ok) {
				throw new Error(data?.error?.message ?? `HTTP ${response.status}`);
			}
			return data;
		}

		function useLiveState(readSettings) {
			const [state, setState] = react.useState({
				status: 'loading',
				runtime: undefined,
				error: null,
				fetchedAt: 0,
				controlAvailable: false,
			});
			const readRef = react.useRef(null);
			react.useEffect(() => {
				let alive = true;
				const read = async () => {
					try {
						if (typeof fetch === 'function') {
							const res = await fetch('/api/llm-resilience/status', {
								credentials: 'same-origin',
								cache: 'no-store',
							});
							if (!alive) return;
							if (res.ok) {
								const data = await res.json();
								if (!alive) return;
								if (data?.ok) {
									setState({
										status: 'ready',
										runtime: data.runtime,
										error: null,
										fetchedAt: Date.now(),
										controlAvailable: true,
									});
									return;
								}
							}
						}
					} catch {
						// 宿主未挂载控制路由时优雅降级到 settings.describe
					}
					try {
						const response = await readSettings();
						if (!alive) return;
						if (!response?.ok) {
							setState((current) => ({
								...current,
								status: 'error',
								error: response?.error?.message ?? 'settings.describe failed',
							}));
							return;
						}
						const row = (response.value?.namespaces ?? []).find((entry) => entry.ns === NS);
						setState({
							status: 'ready',
							runtime: row?.value?.runtime,
							error: null,
							fetchedAt: Date.now(),
							controlAvailable: false,
						});
					} catch (failure) {
						if (!alive) return;
						setState((current) => ({
							...current,
							status: 'error',
							error: failure?.message ?? String(failure),
						}));
					}
				};
				readRef.current = read;
				void read();
				const timer = setInterval(() => void read(), 4000);
				return () => {
					alive = false;
					readRef.current = null;
					clearInterval(timer);
				};
			}, []);
			const refresh = () => { void readRef.current?.(); };
			const setRuntime = (runtime) =>
				setState((current) => ({
					...current,
					status: 'ready',
					runtime,
					error: null,
					fetchedAt: Date.now(),
				}));
			return { ...state, refresh, setRuntime };
		}

		/** 熔断状态面板：一行一个 target，支持随时手动探活与解锁。 */
		function LiveState(props) {
			const { live, enabled, readOnly, t } = props;
			const [busy, setBusy] = react.useState({});
			const [unlockingAll, setUnlockingAll] = react.useState(false);
			const [feedback, setFeedback] = react.useState({});
			const [globalFeedback, setGlobalFeedback] = react.useState(null);
			const now = Date.now();
			const targets = Array.isArray(live.runtime?.targets) ? live.runtime.targets : [];
			const canControl = live.controlAvailable === true && !readOnly;
			const hasUnlockable = targets.some((row) => row.state !== 'closed' || (row.failures ?? 0) > 0);

			const runProbe = async (key) => {
				if (!canControl || busy[key]) return;
				setBusy((cur) => ({ ...cur, [key]: 'probe' }));
				setFeedback((cur) => ({ ...cur, [key]: null }));
				setGlobalFeedback(null);
				try {
					const data = await postControl('/api/llm-resilience/probe', { key });
					if (data.runtime) live.setRuntime(data.runtime);
					const res = data.result ?? {};
					if (res.outcome === 'success') {
						setFeedback((cur) => ({
							...cur,
							[key]: { tone: 'ok', text: t('liveProbeOk', { time: formatMs(res.durationMs ?? 0) }) },
						}));
					} else if (res.outcome === 'inconclusive') {
						setFeedback((cur) => ({
							...cur,
							[key]: { tone: 'warn', text: t('liveProbeInconclusive', { code: res.code ?? 'UNKNOWN' }) },
						}));
					} else {
						setFeedback((cur) => ({
							...cur,
							[key]: { tone: 'err', text: t('liveProbeFail', { code: res.code ?? 'UNKNOWN' }) },
						}));
					}
				} catch (err) {
					setFeedback((cur) => ({
						...cur,
						[key]: { tone: 'err', text: t('liveActionError', { message: err?.message ?? String(err) }) },
					}));
				} finally {
					setBusy((cur) => ({ ...cur, [key]: null }));
				}
			};

			const runUnlock = async (key) => {
				if (!canControl || busy[key]) return;
				setBusy((cur) => ({ ...cur, [key]: 'unlock' }));
				setFeedback((cur) => ({ ...cur, [key]: null }));
				setGlobalFeedback(null);
				try {
					const data = await postControl('/api/llm-resilience/unlock', { key });
					if (data.runtime) live.setRuntime(data.runtime);
					setFeedback((cur) => ({ ...cur, [key]: { tone: 'ok', text: t('liveUnlocked') } }));
				} catch (err) {
					setFeedback((cur) => ({
						...cur,
						[key]: { tone: 'err', text: t('liveActionError', { message: err?.message ?? String(err) }) },
					}));
				} finally {
					setBusy((cur) => ({ ...cur, [key]: null }));
				}
			};

			const runUnlockAll = async () => {
				if (!canControl || unlockingAll) return;
				setUnlockingAll(true);
				setGlobalFeedback(null);
				try {
					const data = await postControl('/api/llm-resilience/unlock', { all: true });
					if (data.runtime) live.setRuntime(data.runtime);
					setFeedback({});
					setGlobalFeedback({ tone: 'ok', text: t('liveUnlockedAll') });
				} catch (err) {
					setGlobalFeedback({ tone: 'err', text: t('liveActionError', { message: err?.message ?? String(err) }) });
				} finally {
					setUnlockingAll(false);
				}
			};

			return jsx.jsxs('div', {
				className: 'lfSection',
				children: [
					jsx.jsxs('div', {
						className: 'lfSectionHead',
						children: [
							jsx.jsx('span', { className: 'ccTitle', children: t('live') }),
							live.fetchedAt > 0
								? jsx.jsx('span', {
										className: 'lfCount',
										children: t('liveUpdated', { age: formatAge(now - live.fetchedAt) }),
									})
								: null,
							canControl && hasUnlockable
								? jsx.jsx('button', {
										type: 'button',
										className: 'ccReset lfLiveBtn',
										disabled: unlockingAll,
										onClick: () => void runUnlockAll(),
										children: unlockingAll ? t('liveUnlocking') : t('liveUnlockAll'),
									})
								: null,
						],
					}),
					jsx.jsx('p', { className: 'ccHint', children: t('liveHint') }),
					live.error === null
						? null
						: jsx.jsx('p', { className: 'ccError', children: t('liveError', { message: live.error }) }),
					globalFeedback
						? jsx.jsx('p', {
								className: globalFeedback.tone === 'err' ? 'ccError' : 'lfLiveFeedback lfLiveFeedbackOk',
								children: globalFeedback.text,
							})
						: null,
					!enabled
						? jsx.jsx('p', { className: 'ccHint', children: t('liveDisabled') })
						: targets.length === 0
							? jsx.jsx('p', { className: 'ccHint', children: t('liveEmpty') })
							: jsx.jsxs('div', {
									className: 'lfLiveRows',
									children: targets.map((row) => {
										const lockedFor = Number(row.lockedUntil) - now;
										const rowBusy = busy[row.key];
										const rowFeedback = feedback[row.key];
										const canUnlockRow = row.state !== 'closed' || (row.failures ?? 0) > 0;
										return jsx.jsxs(
											'div',
											{
												className: 'lfLiveRow',
												children: [
													jsx.jsxs('div', {
														className: 'lfLiveRowMain',
														children: [
															jsx.jsx('span', { className: liveDotClass(row.state) }),
															jsx.jsx('span', {
																className: 'lfLiveName',
																children: row.label || row.key,
															}),
															jsx.jsx('span', {
																className: 'lfLiveState',
																children: t(LIVE_STATE_KEYS[row.state] ?? 'liveStateUnknown'),
															}),
															lockedFor > 0
																? jsx.jsx('span', {
																		className: 'lfLiveDetail',
																		children: t('liveRemaining', { time: formatMs(lockedFor) }),
																	})
																: null,
															jsx.jsx('span', {
																className: 'lfLiveCounts',
																children: [
																	t('liveFailureCount', { n: row.failures ?? 0 }),
																	' · ',
																	t('liveLockCount', { n: row.locks ?? 0 }),
																].join(''),
															}),
															canControl
																? jsx.jsxs('span', {
																		className: 'lfLiveActions',
																		children: [
																			jsx.jsx('button', {
																				type: 'button',
																				className: 'ccReset lfLiveBtn',
																				disabled: Boolean(rowBusy) || unlockingAll,
																				onClick: () => void runProbe(row.key),
																				children: rowBusy === 'probe' ? t('liveProbing') : t('liveProbe'),
																			}),
																			canUnlockRow
																				? jsx.jsx('button', {
																						type: 'button',
																						className: 'ccReset lfLiveBtn',
																						disabled: Boolean(rowBusy) || unlockingAll,
																						onClick: () => void runUnlock(row.key),
																						children: rowBusy === 'unlock' ? t('liveUnlocking') : t('liveUnlock'),
																					})
																				: null,
																		],
																	})
																: null,
														],
													}),
													rowFeedback
														? jsx.jsx('span', {
																className:
																	rowFeedback.tone === 'ok'
																		? 'lfLiveFeedback lfLiveFeedbackOk'
																		: rowFeedback.tone === 'warn'
																			? 'lfLiveFeedback lfLiveFeedbackWarn'
																			: 'lfLiveFeedback lfLiveFeedbackErr',
																children: rowFeedback.text,
															})
														: null,
												],
											},
											row.key ?? row.label,
										);
									}),
								}),
				],
			});
		}

		/** 配置卡片（同时挂载在「设置 → 模型回退链」与插件详情页）。 */
		function FallbackCard(props) {
			const { t, useScope, useCatalog, reloadCatalog, useLive, mutate } = props;
			const snapshot = useScope((value) => value);
			const catalog = useCatalog();
			const catalogReady = catalog !== undefined && catalog !== null;
			const live = useLive();
			const [draft, setDraft] = react.useState(null);
			const [error, setError] = react.useState(null);
			const [saved, setSaved] = react.useState(false);
			const [saving, setSaving] = react.useState(false);
			const [advancedOpen, setAdvancedOpen] = react.useState(false);
			// 「已保存」是瞬时反馈：2.5 秒后自动收起，不让 sticky 操作栏一直挂着。
			react.useEffect(() => {
				if (!saved) return undefined;
				const timer = setTimeout(() => setSaved(false), 2500);
				return () => clearTimeout(timer);
			}, [saved]);

			if (snapshot?.status === 'loading' || snapshot?.status === undefined) {
				return jsx.jsxs('div', {
					className: 'ccWrap',
					children: [
						jsx.jsx('span', { className: 'ccTitle', children: t('title') }),
						jsx.jsx('p', { className: 'ccHint', children: t('loading') }),
					],
				});
			}
			if (snapshot.status === 'unavailable' || snapshot.mode === 'memory') {
				return jsx.jsxs('div', {
					className: 'ccWrap',
					children: [
						jsx.jsx('span', { className: 'ccTitle', children: t('title') }),
						jsx.jsx('p', { className: 'ccError', children: t('unavailable') }),
					],
				});
			}

			const value = snapshot.value;
			if (value === undefined) {
				return jsx.jsxs('div', {
					className: 'ccWrap',
					children: [
						jsx.jsx('span', { className: 'ccTitle', children: t('title') }),
						jsx.jsx('p', { className: 'ccError', children: t('unavailable') }),
					],
				});
			}

			const readOnly = snapshot.writable === false;
			const shown = draft ?? configDraft(value);
			const route = typeof value.route === 'string' && value.route !== '' ? value.route : DEFAULT_ROUTE;
			const errors = validateDraft(shown, route, catalogReady ? catalog : undefined);
			const dirty = draft !== null;

			const update = (patch) => {
				setSaved(false);
				setError(null);
				setDraft((current) => ({ ...(current ?? configDraft(value)), ...patch }));
			};
			const modelChoicesOf = (provider) => {
				const group = (catalog?.groups ?? []).find((entry) => entry.id === provider);
				return (group?.models ?? []).map((model) => ({
					id: model.id,
					name: model.name ?? model.id,
					reasoning: model.reasoning,
				}));
			};
			const editTarget = (index, patch) => {
				const base = draft ?? configDraft(value);
				update({
					targets: base.targets.map((target, position) => {
						if (position !== index) return target;
						const next = { ...target, ...patch };
						// provider 由目录下拉选择：换 provider 时把 model 收敛到新目录的第一项，
						// 不允许留下一个属于旧 provider 的 model id。
						if (patch.provider !== undefined && patch.provider !== target.provider) {
							next.model = modelChoicesOf(patch.provider)[0]?.id ?? '';
						}
						return next;
					}),
				});
			};
			const moveTarget = (index, delta) => {
				const base = draft ?? configDraft(value);
				update({ targets: moveIn(base.targets, index, delta) });
			};
			const removeTarget = (index) => {
				const base = draft ?? configDraft(value);
				update({ targets: base.targets.filter((_, position) => position !== index) });
			};
			const addTarget = () => {
				const base = draft ?? configDraft(value);
				update({ targets: [...base.targets, defaultTarget()] });
			};
			const discard = () => {
				setDraft(null);
				setError(null);
				setSaved(false);
			};
			const commit = async () => {
				if (saving || errors.length > 0 || readOnly || !catalogReady) return;
				setSaving(true);
				setError(null);
				setSaved(false);
				try {
					if (!(await mutate(buildOps(shown)))) throw new Error(t('writeRefused'));
					setDraft(null);
					setSaved(true);
					// 调小锁定时长后立刻拉一次最新状态，避免等 4 秒轮询。
					live.refresh?.();
				} catch (failure) {
					setError(failure?.message ?? String(failure));
				} finally {
					setSaving(false);
				}
			};

			const providerChoices = (catalog?.groups ?? [])
				.filter((group) => group.id !== route)
				.map((group) => ({
					id: group.id,
					name: group.name ?? group.id,
				}));
			const enabledCount = shown.targets.filter((target) => target.enabled !== false).length;

			return jsx.jsxs('div', {
				className: 'ccWrap',
				children: [
					jsx.jsxs('div', {
						className: 'lfHead',
						children: [
							jsx.jsx('span', { className: 'ccTitle', children: t('title') }),
							jsx.jsx('span', {
								className: 'lfRoute',
								title: t('routeHint'),
								children: ['route · ', route],
							}),
						],
					}),
					jsx.jsx('p', { className: 'ccHint lfHint', children: t('hint') }),
					readOnly ? jsx.jsx('p', { className: 'ccError', children: t('readOnly') }) : null,
					jsx.jsxs('div', {
						className: 'lfRow',
						children: [
							jsx.jsx('input', {
								type: 'checkbox',
								className: 'ccCheck',
								checked: shown.enabled,
								disabled: readOnly,
								'aria-label': t('enabled'),
								onChange: (event) => update({ enabled: event.target.checked }),
							}),
							jsx.jsxs('div', {
								className: 'lfRowText',
								children: [
									jsx.jsx('span', { className: 'lfRowLabel', children: t('enabled') }),
									jsx.jsx('p', { className: 'lfRowHint', children: t('enabledHint') }),
								],
							}),
						],
					}),

					jsx.jsx(LiveState, { live, enabled: shown.enabled, readOnly, t }),

					jsx.jsxs('div', {
						className: 'lfSection',
						children: [
							jsx.jsxs('div', {
								className: 'lfSectionHead',
								children: [
									jsx.jsx('span', { className: 'ccTitle', children: t('targets') }),
									jsx.jsx('span', {
										className: 'lfCount',
										children: t('targetCount', {
											total: shown.targets.length,
											enabled: enabledCount,
										}),
									}),
									jsx.jsx('button', {
										type: 'button',
										className: 'ccReset',
										disabled: readOnly,
										onClick: addTarget,
										children: `+ ${t('addTarget')}`,
									}),
								],
							}),
							shown.targets.length === 0
								? jsx.jsx('p', { className: 'ccHint', children: t('targetsEmpty') })
								: null,
							catalog === undefined
								? jsx.jsx('p', { className: 'ccHint', children: t('catalogLoading') })
								: null,
							catalog === null
								? jsx.jsxs('div', {
										className: 'ccRow',
										children: [
											jsx.jsx('p', { className: 'ccError', children: t('catalogFailed') }),
											jsx.jsx('button', {
												type: 'button',
												className: 'ccReset',
												onClick: reloadCatalog,
												children: t('catalogRetry'),
											}),
										],
									})
								: null,
							shown.targets.length > 0
								? jsx.jsx('p', { className: 'ccHint', children: t('effortHint') })
								: null,
							...shown.targets.map((target, index) =>
								jsx.jsx(
									TargetRow,
									{
										target,
										index,
										total: shown.targets.length,
										t,
										disabled: readOnly,
										choicesDisabled: !catalogReady,
										providerChoices,
										modelChoicesOf,
										onEdit: (patch) => editTarget(index, patch),
										onMove: (delta) => moveTarget(index, delta),
										onRemove: () => removeTarget(index),
									},
									index,
								),
							),
						],
					}),

					jsx.jsxs('div', {
						className: 'lfSection',
						children: [
							jsx.jsx('div', {
								className: 'lfSectionHead',
								children: jsx.jsx('span', { className: 'ccTitle', children: t('limits') }),
							}),
							jsx.jsx('p', { className: 'ccHint', children: t('limitsHint') }),
							jsx.jsxs('div', {
								className: 'lfFields',
								children: [
									jsx.jsx(Field, {
										label: t('maxTotalMs'),
										hint: msHint(shown.maxTotalMs),
										value: shown.maxTotalMs,
										disabled: readOnly,
										invalid:
											shown.maxTotalMs === '' ||
											!Number.isFinite(Number(shown.maxTotalMs)) ||
											Number(shown.maxTotalMs) < 0,
										onChange: (value) => update({ maxTotalMs: value }),
									}),
									jsx.jsx(Field, {
										label: t('maxAttempts'),
										value: shown.maxAttempts,
										disabled: readOnly,
										invalid:
											shown.maxAttempts === '' ||
											!Number.isSafeInteger(Number(shown.maxAttempts)) ||
											Number(shown.maxAttempts) < 0,
										onChange: (value) => update({ maxAttempts: value }),
									}),
								],
							}),
						],
					}),

					jsx.jsxs('div', {
						className: 'lfSection',
						children: [
							jsx.jsx('div', {
								className: 'lfSectionHead',
								children: jsx.jsx('span', { className: 'ccTitle', children: t('breaker') }),
							}),
							jsx.jsx('p', { className: 'ccHint', children: t('breakerHint') }),
							jsx.jsxs('div', {
								className: 'lfFields',
								children: [
									jsx.jsx(Field, {
										label: t('failureThreshold'),
										value: shown.failureThreshold,
										disabled: readOnly,
										invalid:
											!Number.isSafeInteger(Number(shown.failureThreshold)) ||
											Number(shown.failureThreshold) < 1,
										onChange: (value) => update({ failureThreshold: value }),
									}),
									jsx.jsx(Field, {
										label: t('lockMinutes'),
										value: shown.lockMinutes,
										disabled: readOnly,
										invalid: !(Number(shown.lockMinutes) > 0),
										onChange: (value) => update({ lockMinutes: value }),
									}),
									jsx.jsxs('label', {
										className: 'lfField',
										children: [
											jsx.jsx('span', { children: t('probeMode') }),
											jsx.jsxs(SelectBox, {
												className: 'ccSelect lfSelect',
												value: probeModeOf(shown),
												disabled: readOnly,
												'aria-label': t('probeMode'),
												onChange: (event) => update(applyProbeMode(event.target.value)),
												children: [
													jsx.jsx('option', { value: 'sync', children: t('probeModeSync') }),
													jsx.jsx('option', { value: 'background', children: t('probeModeBackground') }),
													jsx.jsx('option', { value: 'none', children: t('probeModeNone') }),
												],
											}),
										],
									}),
								],
							}),
							jsx.jsx('p', {
								className: 'ccHint',
								children:
									probeModeOf(shown) === 'background'
										? t('probeModeBackgroundHint')
										: probeModeOf(shown) === 'none'
											? t('probeModeNoneHint')
											: t('probeModeSyncHint'),
							}),
							(() => {
								const advInvalid =
									!(Number(shown.probeTimeoutMs) > 0) ||
									!Number.isSafeInteger(Number(shown.probeMaxTokens)) ||
									Number(shown.probeMaxTokens) < 1 ||
									shown.probePrompt.trim() === '' ||
									shown.stateFile.trim() === '';
								const isOpen = advancedOpen || advInvalid;
								return jsx.jsxs('div', {
									className: 'lfDisclosure',
									children: [
										jsx.jsxs('button', {
											type: 'button',
											className: 'lfDisclosureHead',
											'aria-expanded': isOpen,
											onClick: () => setAdvancedOpen((cur) => !cur),
											children: [
												jsx.jsx('span', {
													className: isOpen ? 'lfDisclosureCaret lfDisclosureCaretOpen' : 'lfDisclosureCaret',
													'aria-hidden': 'true',
												}),
												jsx.jsx('span', { children: t('advancedParams') }),
												jsx.jsx('span', { className: 'lfDisclosureSub', children: t('advancedParamsHint') }),
											],
										}),
										isOpen
											? jsx.jsxs('div', {
													className: 'lfDisclosureBody',
													children: [
														jsx.jsxs('div', {
															className: 'lfFields',
															children: [
																jsx.jsx(Field, {
																	label: t('probeTimeout'),
																	hint: msHint(shown.probeTimeoutMs),
																	value: shown.probeTimeoutMs,
																	disabled: readOnly,
																	invalid: !(Number(shown.probeTimeoutMs) > 0),
																	onChange: (value) => update({ probeTimeoutMs: value }),
																}),
																jsx.jsx(Field, {
																	label: t('probeMaxTokens'),
																	value: shown.probeMaxTokens,
																	disabled: readOnly,
																	invalid:
																		!Number.isSafeInteger(Number(shown.probeMaxTokens)) ||
																		Number(shown.probeMaxTokens) < 1,
																	onChange: (value) => update({ probeMaxTokens: value }),
																}),
																jsx.jsx(Field, {
																	label: t('probePrompt'),
																	value: shown.probePrompt,
																	disabled: readOnly,
																	invalid: shown.probePrompt.trim() === '',
																	wide: true,
																	onChange: (value) => update({ probePrompt: value }),
																}),
															],
														}),
														jsx.jsxs('label', {
															className: 'lfField lfFieldWide',
															children: [
																jsx.jsx('span', { children: t('stateFile') }),
																jsx.jsx('input', {
																	className:
																		shown.stateFile.trim() === ''
																			? 'ccInput lfStateInput ccInputInvalid'
																			: 'ccInput lfStateInput',
																	value: shown.stateFile,
																	disabled: readOnly,
																	onChange: (event) => update({ stateFile: event.target.value }),
																}),
																jsx.jsx('span', { className: 'lfFieldHint', children: t('stateFileHint') }),
															],
														}),
													],
												})
											: null,
									],
								});
							})(),
						],
					}),

					jsx.jsxs('div', {
						className: 'lfSection',
						children: [
							jsx.jsx('div', {
								className: 'lfSectionHead',
								children: jsx.jsx('span', { className: 'ccTitle', children: t('toolCalls') }),
							}),
							jsx.jsxs('div', {
								className: 'ccRow',
								children: [
									jsx.jsx('input', {
										type: 'checkbox',
										className: 'ccCheck',
										checked: shown.retryMalformed,
										disabled: readOnly,
										'aria-label': t('retryMalformed'),
										onChange: (event) => update({ retryMalformed: event.target.checked }),
									}),
									jsx.jsx('span', { className: 'ccLabel', children: t('retryMalformed') }),
								],
							}),
							jsx.jsx('p', { className: 'ccSubHint', children: t('retryMalformedHint') }),
						],
					}),

				errors.length > 0 && dirty
					? jsx.jsxs('div', {
							className: 'lfErrors',
							children: [
								jsx.jsx('p', { className: 'ccError', children: t('invalid') }),
								jsx.jsx('ul', {
									className: 'ccList',
									children: errors.slice(0, 8).map((entry, index) =>
										jsx.jsx(
											'li',
											{ children: t(entry.key, entry.params) },
											`${entry.key}-${index}`,
										),
									),
								}),
							],
						})
					: null,
				error === null ? null : jsx.jsx('p', { className: 'ccError', children: error }),
				// 操作栏 sticky 在滚动容器底部：改第 1 条目标时「保存」就在手边，
				// 不用滚过整条链。保存后在原位显示「已保存」，2.5 秒后自动收起。
				dirty || saved
					? jsx.jsxs('div', {
							className: 'lfBar',
							children: [
								jsx.jsx('button', {
									type: 'button',
									className: 'lfPrimary',
									disabled: saving || readOnly || errors.length > 0 || !catalogReady || !dirty,
									onClick: () => void commit(),
									children: t('save'),
								}),
								jsx.jsx('button', {
									type: 'button',
									className: 'ccReset',
									disabled: !dirty,
									onClick: discard,
									children: t('discard'),
								}),
								jsx.jsx('span', {
									className: 'lfSummary',
									children: !dirty
										? t('saved')
										: catalogReady
											? t('unsaved')
											: t('catalogBlocked'),
								}),
							],
						})
					: null,
				],
			});
		}

		/** 解析模型目录读取函数：优先 DSH 0.3+ 的 remote.models.catalog，回退 0.2.x 的 remote.session.modelCatalog。 */
		function resolveModelCatalogRemote(ctx) {
			const models = (typeof ctx?.get === 'function' ? ctx.get('remote.models') : undefined) ?? ctx?.remote?.models;
			if (typeof models?.catalog === 'function') return () => models.catalog();
			const session = (typeof ctx?.get === 'function' ? ctx.get('remote.session') : undefined) ?? ctx?.remote?.session;
			if (typeof session?.modelCatalog === 'function') return () => session.modelCatalog();
			return null;
		}

		/**
		 * 会话模型目录：懒加载；失败是事实而不是空选择器（可以用 reload 重试）。
		 *
		 * provider/model 只能从这里选，不再提供自由输入。
		 */
		function useCatalogService(ctx) {
			let state = { status: 'idle', value: undefined };
			const listeners = new Set();
			const notify = () => {
				for (const listener of listeners) listener();
			};
			const load = () => {
				if (state.status === 'loading') return;
				const fetchCatalog = resolveModelCatalogRemote(ctx);
				if (fetchCatalog === null) {
					state = { status: 'failed', value: null };
					notify();
					return;
				}
				state = { status: 'loading', value: undefined };
				notify();
				Promise.resolve()
					.then(() => fetchCatalog())
					.then((response) => {
						if (!response?.ok) {
							throw new Error(
								response?.error === undefined
									? 'modelCatalog failed'
									: `${response.error.code}: ${response.error.message}`,
							);
						}
						state = { status: 'ready', value: response.value };
					})
					.catch(() => {
						state = { status: 'failed', value: null };
					})
					.finally(notify);
			};
			if (typeof ctx?.inject === 'function') {
				ctx.inject(['remote.models'], () => {
					if (state.status === 'failed' || state.status === 'idle') load();
				});
			}
			const useCatalog = () => {
				const [value, setValue] = react.useState(() => state.value);
				react.useEffect(() => {
					load();
					const listener = () => setValue(state.value);
					listeners.add(listener);
					listener();
					return () => {
						listeners.delete(listener);
					};
				}, []);
				return value;
			};
			return { useCatalog, reload: load };
		}

		/** 汇总当前表单快照，供轻量导流入口展示简明状态。 */
		function entrySummary(snapshot) {
			if (snapshot === undefined || snapshot === null || snapshot.status === 'loading') {
				return { status: 'loading', route: DEFAULT_ROUTE, total: 0, enabled: 0 };
			}
			if (snapshot.status === 'unavailable' || snapshot.mode === 'memory' || snapshot.value === undefined) {
				return { status: 'unavailable', route: DEFAULT_ROUTE, total: 0, enabled: 0 };
			}
			const value = snapshot.value;
			const route = typeof value.route === 'string' && value.route !== '' ? value.route : DEFAULT_ROUTE;
			const targets = Array.isArray(value.targets) ? value.targets : [];
			const enabled = targets.filter((target) => target?.enabled !== false).length;
			if (value.enabled === false) {
				return { status: 'disabled', route, total: targets.length, enabled };
			}
			return {
				status: enabled > 0 ? 'active' : 'empty',
				route,
				total: targets.length,
				enabled,
			};
		}

		/**
		 * 从设置弹窗跳转插件详情页前先关闭设置弹窗：SettingsPanel 通过 useModalLayer
		 * 监听 Escape 键关闭，settings.models.footer 不直接接收 close 回调。
		 */
		function dismissSettingsModal() {
			if (typeof document === 'undefined' || typeof KeyboardEvent === 'undefined') return;
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		}

		/**
		 * 在已经打开的设置弹窗里直接切到本插件的 `settings.section` 标签，
		 * 避免跳到插件详情页再滚过整篇 README。
		 */
		function selectSettingsSection(label) {
			if (typeof document === 'undefined' || typeof label !== 'string' || label === '') return false;
			const buttons = document.querySelectorAll('[data-shortcut-modal="settings"] nav button');
			for (const button of buttons) {
				if (button.textContent?.trim() === label) {
					button.click();
					return true;
				}
			}
			return false;
		}

		/** 插件详情页顶部动作栏里的「跳到配置」快捷按钮：一键滚过 README 直达表单。 */
		function JumpToConfigButton(props) {
			const { t, subject } = props;
			if (subject?.kind !== 'bundle' || subject?.pkg?.name !== PACKAGE_NAME) return null;
			return jsx.jsx('button', {
				type: 'button',
				className: 'lfJumpBtn',
				onClick: () => {
					if (typeof document === 'undefined') return;
					const el = document.querySelector('[data-plugin-config]') ?? document.querySelector('.ccWrap');
					el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
				},
				children: t('jumpToConfig'),
			});
		}

		/** 「设置 → 模型」底部轻量导流卡：优先直接切到设置里的「模型回退链」标签。 */
		function FallbackModelsEntry(props) {
			const { t, useScope, openConfig } = props;
			const snapshot = useScope((value) => value);
			const info = entrySummary(snapshot);
			const meta =
				info.status === 'loading'
					? t('loading')
					: info.status === 'unavailable'
						? t('entryUnavailable')
						: info.status === 'disabled'
							? t('entryDisabled', { total: info.total })
							: info.status === 'empty'
								? t('entryEmpty')
								: t('entryActive', { enabled: info.enabled, total: info.total });

			return jsx.jsxs('div', {
				className: 'lfEntryCard',
				children: [
					jsx.jsxs('div', {
						className: 'lfEntryBody',
						children: [
							jsx.jsxs('div', {
								className: 'lfEntryHead',
								children: [
									jsx.jsx('span', { className: 'lfEntryTitle', children: t('title') }),
									jsx.jsx('span', {
										className: 'lfRoute',
										title: t('routeHint'),
										children: ['route · ', info.route],
									}),
								],
							}),
							jsx.jsx('p', { className: 'lfEntryMeta', children: meta }),
						],
					}),
					jsx.jsx('button', {
						type: 'button',
						className: 'lfPrimary lfEntryBtn',
						onClick: () => {
							if (selectSettingsSection(t('title'))) return;
							dismissSettingsModal();
							openConfig();
						},
						children: t('entryConfigure'),
					}),
				],
			});
		}

		/** 模型选择器下拉菜单底部的轻量入口：点击关闭菜单并直达插件配置页。 */
		function FallbackModelMenuOption(props) {
			const { t, useScope, openConfig, dismiss } = props;
			const snapshot = useScope((value) => value);
			const info = entrySummary(snapshot);
			const status =
				info.status === 'active'
					? t('menuActive', { enabled: info.enabled })
					: info.status === 'disabled'
						? t('menuDisabled')
						: info.status === 'empty'
							? t('menuEmpty')
							: '';

			return jsx.jsx('div', {
				className: 'lfMenuWrap',
				children: jsx.jsxs('button', {
					type: 'button',
					className: 'lfMenuRow',
					onClick: () => {
						dismiss?.();
						openConfig();
					},
					children: [
						jsx.jsx('span', { className: 'lfMenuLabel', children: t('menuLabel') }),
						jsx.jsx('span', { className: 'lfMenuStatus', children: status }),
						jsx.jsx('span', { className: 'lfMenuChevron', 'aria-hidden': 'true' }),
					],
				}),
			});
		}

		/** 注册主配置卡片、设置弹窗独立页签与轻量导流入口。 */
		function apply(ctx) {
			const t = ctx.locale.bind(NS);
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'llm-resilience: card copy');

			// 设置平面按 profile entry id 索引表单，不是插件自己的命名空间。
			// 这个字面量必须与 cordis.patch.yml 的 `- id` 一致。
			const form = ctx.configForms.get('llm-fallback');
			const scope = {
				getSnapshot: () => form.getSnapshot(),
				subscribe: (listener) => form.subscribe(listener),
				mutate: (ops) => form.mutate(ops),
			};
			const useScope = (select) => {
				const [snapshot, setSnapshot] = react.useState(() => scope.getSnapshot());
				react.useEffect(() => scope.subscribe(() => setSnapshot(scope.getSnapshot())), []);
				return select(snapshot);
			};
			const catalogService = useCatalogService(ctx);
			const cardProps = () => ({
				t,
				mutate: (ops) => scope.mutate(ops),
				useCatalog: catalogService.useCatalog,
				reloadCatalog: catalogService.reload,
				useLive: () => useLiveState(() => ctx.remote.settings.describe()),
				useScope,
			});

			// 完整表单同时挂载在两处：
			// 1) 「设置 → 模型回退链」（settings.section，order 15 紧跟「模型」），无 README 干扰；
			// 2) 「插件 → 已安装插件 → dsh-llm-resilience」详情页（plugins.bundle.config），并在详情页顶部放「跳到配置」按钮。
			ctx.effect(
				() =>
					ctx.configForms.whileServed([NS], () => {
						const stopSettings = ctx.slots.inject('settings.section', () =>
							ctx.slots.register(
								{
									name: 'settings.section',
									id: NS,
									order: 15,
									label: () => t('title'),
									locale: NS,
									inject: cardProps,
								},
								FallbackCard,
							),
						);
						const stopBundle = ctx.slots.inject('plugins.bundle.config', () =>
							ctx.slots.register(
								{
									name: 'plugins.bundle.config',
									key: PACKAGE_NAME,
									order: 30,
									locale: NS,
									inject: cardProps,
								},
								FallbackCard,
							),
						);
						const stopJump = ctx.slots.inject('plugins.detail.actions', () =>
							ctx.slots.register(
								{
									name: 'plugins.detail.actions',
									id: `${NS}-jump`,
									order: 10,
									locale: NS,
									inject: () => ({ t }),
								},
								JumpToConfigButton,
							),
						);
						return () => {
							stopSettings?.();
							stopBundle?.();
							stopJump?.();
						};
					}),
				'llm-resilience: plugins page',
			);

			// 可选轻量导流入口：依赖宿主的 pluginNavigation（由 plugin-manager 提供），
			// 不放进顶层 inject，避免在没有 plugin-manager 的精简 profile 中阻塞加载。
			if (typeof ctx.inject === 'function') {
				ctx.inject(['pluginNavigation'], (navCtx) => {
					const openConfig = () => navCtx.pluginNavigation.openBundle(PACKAGE_NAME);
					navCtx.effect(
						() =>
							navCtx.configForms.whileServed([NS], () => {
								const stopModels = navCtx.slots.inject('settings.models.footer', () =>
									navCtx.slots.register(
										{
											name: 'settings.models.footer',
											id: `${NS}-entry`,
											order: 20,
											locale: NS,
											inject: () => ({ t, useScope, openConfig }),
										},
										FallbackModelsEntry,
									),
								);
								const stopMenu = navCtx.slots.inject('conversation.input.model.options', () =>
									navCtx.slots.register(
										{
											name: 'conversation.input.model.options',
											id: `${NS}-menu`,
											order: 90,
											locale: NS,
											inject: () => ({ t, useScope, openConfig }),
										},
										FallbackModelMenuOption,
									),
								);
								return () => {
									stopModels?.();
									stopMenu?.();
								};
							}),
						'llm-resilience: quick entries',
					);
				});
			}
		}

		/** 必需客户端服务；名字写错 = entry 永远 pending。 */
		const inject = ['locale', 'remote', 'remote.session', 'remote.settings', 'configForms', 'slots'];

		exports.apply = apply;
		exports.inject = inject;
		exports.__test = {
			DEFAULTS,
			applyProbeMode,
			buildOps,
			configDraft,
			defaultTarget,
			entrySummary,
			formatAge,
			formatMs,
			moveIn,
			probeModeOf,
			reasoningChoices,
			resolveModelCatalogRemote,
			retryPlanRows,
			storedTarget,
			validateDraft,
		};
		return module.exports;
	},
});
