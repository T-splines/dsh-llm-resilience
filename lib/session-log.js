/**
 * 会话日志里的 fallback 事件。
 *
 * 这些记录是 `plugin:` 命名空间下的 **ignorable** 事件：认识的插件可以读，
 * 不认识的前端会保留并跳过，不进入模型可见的 surface，也不影响 fork/resume。
 * 记录失败绝不能影响正在进行的 LLM 请求，所以这里吞掉所有异常并只警告一次。
 *
 * @module dsh-llm-resilience/session-log
 */

import { appendPluginRecord } from '@deepseek-ai/dsh-session';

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

/** 坐标推导关心的四种事件；其余事件直接跳过。 */
const COORD_EVENTS = new Set(['turn/start', 'turn/end', 'step/start', 'step/end']);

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
	let turn = seed?.turn ?? null;
	let step = seed?.step ?? null;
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
			default:
				break;
		}
	}
	return { turn, step };
}

/**
 * 把重试事件发射成宿主认识的一等事件，让聊天流里出现重试提示。
 *
 * 失败绝不打断请求：拿不到会话、推算不出坐标、append 抛错，一律静默退化。
 * 与 `createSessionRecorder` 并存——旧 `plugin:` 记录仍然写。
 *
 * @param sessions - 宿主 `ctx.sessions`；没有它时返回空发射器。
 * @param logger - cordis logger。
 * @returns `(sessionId, event) => { emitted: boolean, retryId?: string }`
 */
export function createRetryEmitter(sessions, logger) {
	let warned = false;
	/** 每个会话各自的扫描缓存。 */
	const states = new Map();
	/** `sessionId|chainId` → retryId：并发请求各自独立成链。 */
	const chains = new Map();
	let counter = 0;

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
				state = { scanned: 0, turn: null, step: null, chainId: undefined, retryId: undefined };
				states.set(sessionId, state);
			}

			// 增量续扫：只处理上次之后新增的事件，并以已有状态为初值。
			// 若会话日志被截断或重建（长度回退），从头重扫，避免坐标永久停在旧位置。
			// 我们自己追加的 llm/retry 不在 COORD_EVENTS 里，会被跳过，不影响坐标。
			const log = session.log;
			if (log.length < state.scanned) {
				state.scanned = 0;
				state.turn = null;
				state.step = null;
			}
			if (log.length > state.scanned) {
				const coords = currentCoords(log, state.scanned, log.length, {
					turn: state.turn,
					step: state.step,
				});
				state.turn = coords.turn;
				state.step = coords.step;
				state.scanned = log.length;
			}

			// 没有打开中的 turn/step 就没有位置可放，退化为不发射。
			if (state.turn === null || state.step === null) return { emitted: false };

			if (event.kind === 'retry-started') {
				const chainKey = event.chainId ?? 'default';
				const retryId = chains.get(`${sessionId}|${chainKey}`) ?? event.retryId;
				if (retryId === undefined) return { emitted: false };
				session.append(RETRY_EVENT_TYPES.started, {
					retryId,
					turn: state.turn,
					step: state.step,
					retry: event.attempt,
				});
				return { emitted: true, retryId };
			}

			if (event.kind !== 'retry') return { emitted: false };

			// 一条重试链由 `chainId` 标识（适配器层每次 attemptTarget 分配一个）。
			// 同一 chainId 的多次重试共用一个 retryId。并发请求（标题请求 + 主请求）
			// 各有自己的 chainId，因此必须按 chainId 分别记忆，不能只存一个。
			const chainKey = event.chainId ?? 'default';
			let retryId = chains.get(`${sessionId}|${chainKey}`);
			if (retryId === undefined) {
				counter += 1;
				retryId = `llm-resilience:${counter}`;
				chains.set(`${sessionId}|${chainKey}`, retryId);
			}

			session.append(RETRY_EVENT_TYPES.scheduled, {
				retryId,
				turn: state.turn,
				step: state.step,
				retry: event.attempt,
				maxRetries: event.maxRetries ?? event.attempt,
				delayMs: event.delayMs ?? 0,
				mode: 'normal',
				provider: event.provider ?? 'fallback',
				policyKey: event.policyKey ?? 'llm-resilience',
				failure: { code: event.code ?? 'UNKNOWN' },
			});
			return { emitted: true, retryId };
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
export function createSessionRecorder(sessions, logger, append = appendPluginRecord) {
	let warned = false;
	return (sessionId, event) => {
		if (sessionId === undefined || sessions?.get === undefined) return;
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
