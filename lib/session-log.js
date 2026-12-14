/**
 * 会话日志里的 fallback 事件。
 *
 * 这些记录是 `plugin:` 命名空间下的 **ignorable** 事件：认识的插件可以读，
 * 不认识的前端会保留并跳过，不进入模型可见的 surface，也不影响 fork/resume。
 * 记录失败绝不能影响正在进行的 LLM 请求，所以这里吞掉所有异常并只警告一次。
 *
 * @module dsh-llm-resilience/session-log
 */

import { randomUUID } from 'node:crypto';

import * as dshSession from '@deepseek-ai/dsh-session';

let defaultAppendPluginRecord = dshSession.appendPluginRecord;
if (typeof defaultAppendPluginRecord !== 'function') {
	try {
		const store = await import('@deepseek-ai/dsh-session-store');
		defaultAppendPluginRecord = store.appendPluginRecord;
	} catch {
		// Graceful fallback when neither package exports appendPluginRecord.
	}
}

export const RECORD_TYPE = 'plugin:llm-fallback';

/**
 * 宿主 `dsh-llm-retry` 用的一等事件类型。它们属于 `KNOWN_SESSION_EVENT_TYPES`，
 * 且 `ignorable` 为 undefined —— 因此会进入会话投影，被 `dsh-client-ui-chat`
 * 渲染成聊天流里的 `model-retry` 节点（含倒计时与重试序号）。
 *
 * 我们复用它而不是自造 UI：不写任何前端代码，样式跟随宿主升级。
 *
 * @see dsh-client-ui-chat 的 retryDefinition / ModelRetryItem
 */
export const RETRY_EVENT_TYPES = {
	scheduled: 'llm/retry',
	started: 'llm/retry-started',
};

/** 坐标与当前 provider 推导关心的五种事件；其余事件直接跳过。 */
const COORD_EVENTS = new Set(['turn/start', 'turn/end', 'step/start', 'step/end', 'request/header']);

/**
 * 内部增量扫描：同时维护当前打开中的 `(turn, step)` 与最近一条 `request/header` 的 `provider`。
 * 宿主冷读校验 `llm/retry` 时不仅要求 `(turn, step)` 匹配，还要求 `data.provider === this.provider`
 * （来自最近一条 `request/header` 的 `header.config.provider`，跨 turn/step 保持直到下次更新）。
 */
function scanCoords(log, start = 0, end = log?.length ?? 0, seed = undefined) {
	let turn = seed?.turn ?? null;
	let step = seed?.step ?? null;
	let provider = seed?.provider ?? null;
	for (let index = Math.max(0, start); index < end; index += 1) {
		const event = log[index];
		if (event === undefined || !COORD_EVENTS.has(event.type)) continue;
		switch (event.type) {
			case 'turn/start':
				turn = event.data?.turn ?? null;
				step = null;
				break;
			case 'turn/end':
				turn = null;
				step = null;
				break;
			case 'step/start':
				step = event.data?.step ?? null;
				break;
			case 'step/end':
				step = null;
				break;
			case 'request/header': {
				const nextProvider = event.data?.header?.config?.provider;
				if (typeof nextProvider === 'string' && nextProvider.length > 0) {
					provider = nextProvider;
				}
				break;
			}
			default:
				break;
		}
	}
	return { turn, step, provider };
}

/**
 * 从会话日志推出当前打开中的 turn/step。
 *
 * 算法与宿主 `openTurnClosers` 一致：`turn/start` 开 turn 并清 step，
 * `turn/end` 全清，`step/start` 开 step，`step/end` 清 step。
 *
 * `start` 允许从上次扫描到的下标续扫，避免长会话每次重试都全量回放。
 * 续扫时把上一轮的结果作为初值传入，避免只看新增片段时把已有状态清空。
 *
 * @param log - 会话事件数组（`session.log`）。
 * @param start - 起始下标，默认 0。
 * @param end - 结束下标（不含），默认到末尾。
 * @param seed - 初值 `{ turn, step }`，续扫时传入上次结果。
 * @returns `{ turn, step }`；未打开时为 null。
 */
export function currentCoords(log, start = 0, end = log?.length ?? 0, seed = undefined) {
	const { turn, step } = scanCoords(log, start, end, seed);
	return { turn, step };
}

/**
 * 宿主冷读会话日志时对 `llm/retry` / `llm/retry-started` 的链式校验
 * （`dsh-session-format-v3-to-v4` / `dsh-session-persistence-jsonl` 的 `Relationships.retry`）。
 * 追加时**不**校验，所以违反它的日志写得进去、重开时读不出来（`stored log is corrupt`）。
 *
 * - 一条重试链 = `(turn, step, provider, policyKey)`；链内 `retry` 从 1 起连续递增，
 *   且从头到尾只有一个 `retryId`。
 * - 一个 `retryId` 在整个会话日志里只能属于一条链。
 * - 若日志含 `turn/start` / `request/header`，`llm/retry` 必须落在当前打开的 `(turn, step)`
 *   且 `provider` 与最近一条 `request/header` 一致。
 * - 每条 `llm/retry-started` 必须对应一条更早、同 `(retryId, retry, turn, step)` 的 `llm/retry`，
 *   且同一 `(retryId, retry)` 只能启动一次。
 *
 * 回放全部日志，返回第一条违反的描述；没有违反返回 null。
 *
 * @param log - 会话事件数组。
 * @returns 违反描述或 null。
 */
export function findRetryChainViolation(log) {
	const retries = [];
	const startedRetries = new Set();
	let seenTurnStart = false;
	let seenHeader = false;
	let turn = null;
	let step = null;
	let nextStep = 1;
	let openProvider;

	for (const event of log) {
		if (!event) continue;
		const data = event.data;
		switch (event.type) {
			case 'turn/start':
				seenTurnStart = true;
				turn = data?.turn ?? null;
				step = null;
				nextStep = 1;
				continue;
			case 'turn/end':
				turn = null;
				step = null;
				continue;
			case 'step/start':
				step = data?.step ?? null;
				continue;
			case 'step/end':
				step = null;
				nextStep += 1;
				continue;
			case 'request/header':
				seenHeader = true;
				openProvider = data?.header?.config?.provider;
				continue;
			default:
				break;
		}

		if (event.type === RETRY_EVENT_TYPES.started) {
			const scheduled = retries.find(
				(candidate) => candidate.data.retryId === data.retryId && candidate.data.retry === data.retry,
			);
			if (scheduled === undefined) {
				return `llm/retry-started pairs no prior scheduled attempt: ${data.retryId}#${data.retry}`;
			}
			if (scheduled.data.turn !== data.turn || scheduled.data.step !== data.step) {
				return `llm/retry-started changes scheduled coordinates: ${data.retryId}#${data.retry}`;
			}
			const startedKey = JSON.stringify([data.retryId, data.retry]);
			if (startedRetries.has(startedKey)) {
				return `llm/retry-started repeats one scheduled attempt: ${data.retryId}#${data.retry}`;
			}
			startedRetries.add(startedKey);
			continue;
		}

		if (event.type !== RETRY_EVENT_TYPES.scheduled) continue;

		if (seenTurnStart && (turn === null || data.turn !== turn || data.step !== (step ?? nextStep - 1))) {
			return `llm/retry does not match the current turn and step: (${data.turn}, ${data.step})`;
		}
		if (seenHeader && data.provider !== openProvider) {
			return `llm/retry provider does not match the open request/header: ${data.provider} !== ${openProvider}`;
		}

		let prior;
		for (const candidate of retries) {
			const value = candidate.data;
			if (
				value.turn === data.turn &&
				value.step === data.step &&
				value.provider === data.provider &&
				value.policyKey === data.policyKey
			) {
				prior = candidate;
			}
		}
		const expected = (prior?.data.retry ?? 0) + 1;
		if (data.retry !== expected) {
			return `llm/retry skips its policy attempt sequence: retry=${data.retry}, expected ${expected}`;
		}
		if (prior === undefined) {
			if (retries.some((candidate) => candidate.data.retryId === data.retryId)) {
				return `llm/retry must keep one retryId per policy chain: ${data.retryId} reused`;
			}
		} else if (prior.data.retryId !== data.retryId) {
			return `llm/retry must keep one retryId per policy chain: ${prior.data.retryId} -> ${data.retryId}`;
		}
		retries.push(event);
	}
	return null;
}

/**
 * 把重试事件发射成宿主认识的一等事件，让聊天流里出现重试提示。
 *
 * 失败绝不打断请求：拿不到会话、推算不出坐标、provider 不匹配、append 抛错，一律静默退化。
 * 与 `createSessionRecorder` 并存——旧 `plugin:` 记录仍然写。
 *
 * 链身份必须满足宿主的链式校验（见 `findRetryChainViolation`）：
 * - fallback 到下一个 target 是**新链**（`retry` 从 1 重新计数），所以 `policyKey` 必须随链走，
 *   不能是常量——常量会让同一步里的第二条链被判成「跳号」。
 * - 自增序号在进程重启后从 1 重来，会与日志里旧链的 `retryId` 撞车，所以用 UUID。
 * - `provider` 必须与最近一条 `request/header` 一致（防止主对话直连、压缩/标题走 fallback 时写坏日志）。
 * - 同一条链锁定首次写入的 `(turn, step, provider)` 且仅按 `lastAttempt + 1` 严格递增，
 *   避免并发请求跨 step 或单次 append 抛错后后续跳号。
 *
 * @param sessions - 宿主 `ctx.sessions`；没有它时返回空发射器。
 * @param logger - cordis logger。
 * @returns `(sessionId, event) => { emitted: boolean, retryId?: string }`
 */
const DEFAULT_MAX_SESSIONS = 1000;
const DEFAULT_MAX_CHAINS = 4000;

function trimMap(map, maxEntries) {
	while (map.size > maxEntries) {
		const oldest = map.keys().next().value;
		if (oldest === undefined) break;
		map.delete(oldest);
	}
}

export function createRetryEmitter(sessions, logger, options = {}) {
	const maxSessions = options.maxSessions ?? DEFAULT_MAX_SESSIONS;
	const maxChains = options.maxChains ?? DEFAULT_MAX_CHAINS;
	let warned = false;
	/** 每个会话各自的扫描缓存。 */
	const states = new Map();
	/**
	 * `sessionId|chainId` → 链身份：`retryId` / `policyKey`、锁定的 `(turn, step, provider)`、
	 * 最近成功排出的序号 `lastAttempt`、已排出映射 `scheduled`、已启动集合 `started`。
	 * 并发请求各自独立成链。
	 */
	const chains = new Map();

	function warnOnce(error) {
		if (warned) return;
		warned = true;
		logger?.warn?.(
			`llm-resilience: cannot emit retry event: ${error instanceof Error ? error.message : String(error)}`,
		);
	}

	return (sessionId, event) => {
		if (sessionId === undefined || sessions?.get === undefined) return { emitted: false };
		let session;
		try {
			session = sessions.get(sessionId);
		} catch {
			return { emitted: false };
		}
		if (session === undefined || !Array.isArray(session.log)) return { emitted: false };

		try {
			let state = states.get(sessionId);
			if (state === undefined) {
				state = { scanned: 0, turn: null, step: null, provider: null };
				states.set(sessionId, state);
				trimMap(states, maxSessions);
			}

			// 增量续扫：只处理上次之后新增的事件，并以已有状态为初值。
			// 若会话日志被截断或重建（长度回退），从头重扫，避免坐标永久停在旧位置。
			// 我们自己追加的 llm/retry 不在 COORD_EVENTS 里，会被跳过，不影响坐标。
			const log = session.log;
			if (log.length < state.scanned) {
				state.scanned = 0;
				state.turn = null;
				state.step = null;
				state.provider = null;
			}
			if (log.length > state.scanned) {
				const coords = scanCoords(log, state.scanned, log.length, {
					turn: state.turn,
					step: state.step,
					provider: state.provider,
				});
				state.turn = coords.turn;
				state.step = coords.step;
				state.provider = coords.provider;
				state.scanned = log.length;
			}

			// 没有打开中的 turn/step 就没有位置可放，退化为不发射。
			if (state.turn === null || state.step === null) return { emitted: false };

			// 一条重试链由 `chainId` 标识（适配器层每次 attemptTarget 分配一个）。
			// 同一 chainId 的多次重试共用一个身份。并发请求（标题请求 + 主请求）
			// 各有自己的 chainId，因此必须按 chainId 分别记忆，不能只存一个。
			const chainKey = event.chainId ?? 'default';
			const fullChainKey = `${sessionId}|${chainKey}`;
			const chain = chains.get(fullChainKey);

			if (event.kind === 'retry-started') {
				// 宿主要求 started 必须对应一条**更早且同序号**的 scheduled（同一坐标），
				// 且同一 (retryId, retry) 只能启动一次。坐标沿用排出时的，不重新推算。
				const scheduled = chain?.scheduled.get(event.attempt);
				if (scheduled === undefined || chain.started.has(event.attempt)) return { emitted: false };
				session.append(RETRY_EVENT_TYPES.started, {
					retryId: chain.retryId,
					turn: scheduled.turn,
					step: scheduled.step,
					retry: event.attempt,
				});
				chain.started.add(event.attempt);
				return { emitted: true, retryId: chain.retryId };
			}

			if (event.kind !== 'retry') return { emitted: false };

			const provider = event.provider ?? 'fallback';
			// 宿主要求 llm/retry 的 provider 必须与最近一条 request/header 完全一致。
			// 没有 request/header 或主对话走其他 provider（如标题/压缩走 fallback）时降级不发射。
			if (state.provider !== provider) return { emitted: false };

			let activeChain = chain;
			if (activeChain === undefined) {
				// 新链必须从 attempt=1 开始（避免 attempt=1 append 失败后 attempt=2 跳号写出）。
				if (event.attempt !== 1) return { emitted: false };
				const token = randomUUID();
				activeChain = {
					retryId: `llm-resilience:${token}`,
					policyKey: `llm-resilience:${token}`,
					turn: state.turn,
					step: state.step,
					provider,
					lastAttempt: 0,
					scheduled: new Map(),
					started: new Set(),
				};
			} else {
				// 同一条链不能跨 turn/step/provider 续写，且必须严格按 lastAttempt + 1 递增。
				if (
					activeChain.turn !== state.turn ||
					activeChain.step !== state.step ||
					activeChain.provider !== provider ||
					event.attempt !== activeChain.lastAttempt + 1
				) {
					return { emitted: false };
				}
			}

			session.append(RETRY_EVENT_TYPES.scheduled, {
				retryId: activeChain.retryId,
				turn: state.turn,
				step: state.step,
				retry: event.attempt,
				maxRetries: event.maxRetries ?? event.attempt,
				delayMs: event.delayMs ?? 0,
				mode: 'normal',
				provider,
				policyKey: activeChain.policyKey,
				failure: { code: event.code ?? 'UNKNOWN' },
			});
			activeChain.lastAttempt = event.attempt;
			activeChain.scheduled.set(event.attempt, { turn: state.turn, step: state.step });
			if (chain === undefined) {
				chains.set(fullChainKey, activeChain);
				trimMap(chains, maxChains);
			}
			return { emitted: true, retryId: activeChain.retryId };
		} catch (error) {
			warnOnce(error);
			return { emitted: false };
		}
	};
}

/**
 * @param sessions - 宿主 `ctx.sessions`；没有它时返回空记录器。
 * @param logger - cordis logger。
 * @param append - 测试注入，默认 `appendPluginRecord`。
 * @returns `(sessionId, event) => void`
 */
export function createSessionRecorder(sessions, logger, append = defaultAppendPluginRecord) {
	let warned = false;
	return (sessionId, event) => {
		if (sessionId === undefined || sessions?.get === undefined) return;
		if (typeof append !== 'function') return;
		let session;
		try {
			session = sessions.get(sessionId);
		} catch {
			return;
		}
		if (session === undefined) return;
		try {
			append(session, RECORD_TYPE, { at: Date.now(), ...event });
		} catch (error) {
			if (warned) return;
			warned = true;
			logger?.warn?.(
				`llm-resilience: cannot append session record: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	};
}
