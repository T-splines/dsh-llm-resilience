import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
	RETRY_EVENT_TYPES,
	createRetryEmitter,
	currentCoords,
	findRetryChainViolation,
} from '../lib/session-log.js';

/** 造一条宿主 `request/header` 事件，声明当前打开请求使用的 provider。 */
function requestHeader(provider = 'fallback') {
	return { type: 'request/header', data: { header: { config: { provider } } } };
}

/**
 * 造一个假 session：`log` 是事件数组，`append` 记录调用。
 * 形状与宿主 `Session` 一致（append(type, data)）。
 */
function fakeSession(seed = []) {
	const log = [...seed];
	return {
		id: 's1',
		log,
		append(type, data) {
			const event = { type, data, seq: log.length + 1 };
			log.push(event);
			return event.seq;
		},
	};
}

// ── 坐标推导 ────────────────────────────────────────────────────────────────

test('currentCoords: 无事件时返回空坐标', () => {
	assert.deepEqual(currentCoords([]), { turn: null, step: null });
});

test('currentCoords: turn/start + step/start 得到打开中的坐标', () => {
	const log = [
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
	];
	assert.deepEqual(currentCoords(log), { turn: 1, step: 1 });
});

test('currentCoords: step/end 清掉 step，turn 仍开着', () => {
	const log = [
		{ type: 'turn/start', data: { turn: 3 } },
		{ type: 'step/start', data: { turn: 3, step: 1 } },
		{ type: 'step/end', data: { turn: 3, step: 1 } },
	];
	assert.deepEqual(currentCoords(log), { turn: 3, step: null });
});

test('currentCoords: turn/end 之后坐标全空', () => {
	const log = [
		{ type: 'turn/start', data: { turn: 3 } },
		{ type: 'step/start', data: { turn: 3, step: 2 } },
		{ type: 'turn/end', data: { turn: 3 } },
	];
	assert.deepEqual(currentCoords(log), { turn: null, step: null });
});

test('currentCoords: 新 turn/start 会重置 step', () => {
	const log = [
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 5 } },
		{ type: 'turn/start', data: { turn: 2 } },
	];
	assert.deepEqual(currentCoords(log), { turn: 2, step: null });
});

test('currentCoords: 无关事件不影响坐标', () => {
	const log = [
		{ type: 'turn/start', data: { turn: 9 } },
		{ type: 'user/message', data: {} },
		{ type: 'step/start', data: { turn: 9, step: 1 } },
		{ type: 'llm/retry', data: { retry: 1 } },
	];
	assert.deepEqual(currentCoords(log), { turn: 9, step: 1 });
});

test('currentCoords: 可从 start 续扫，不重复处理已有前缀', () => {
	const log = [
		{ type: 'turn/start', data: { turn: 4 } },
		{ type: 'step/start', data: { turn: 4, step: 1 } },
		{ type: 'step/end', data: { turn: 4, step: 1 } },
		{ type: 'step/start', data: { turn: 4, step: 2 } },
	];
	const partial = currentCoords(log, 0, 2);
	assert.deepEqual(partial, { turn: 4, step: 1 });
});

// ── retryId 分配 ────────────────────────────────────────────────────────────

test('createRetryEmitter: 同一 chainId 复用 retryId，换链换 id', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
		requestHeader(),
	]);
	const emit = createRetryEmitter({ get: () => session });
	const a = emit('s1', { kind: 'retry', chainId: 'c1', attempt: 1, delayMs: 500, code: 'TIMEOUT' });
	const b = emit('s1', { kind: 'retry', chainId: 'c1', attempt: 2, delayMs: 900, code: 'TIMEOUT' });
	assert.equal(b.retryId, a.retryId, '同一链应复用 retryId');

	// 新链：chainId 变了
	const c = emit('s1', { kind: 'retry', chainId: 'c2', attempt: 1, delayMs: 500, code: 'TIMEOUT' });
	assert.notEqual(c.retryId, a.retryId, '新链应换 retryId');
});

test('createRetryEmitter: 并发请求各自成链（都以 attempt=1 开头也不合并）', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
		requestHeader(),
	]);
	const emit = createRetryEmitter({ get: () => session });
	// 标题请求与主请求并发，chainId 不同
	const title = emit('s1', { kind: 'retry', chainId: 'title', attempt: 1, delayMs: 500, code: 'TIMEOUT' });
	const main = emit('s1', { kind: 'retry', chainId: 'main', attempt: 1, delayMs: 500, code: 'TIMEOUT' });
	assert.notEqual(title.retryId, main.retryId, '并发请求必须是两条链');
});

test('createRetryEmitter: 发 llm/retry 且携带 turn/step/retry/delayMs', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 7 } },
		{ type: 'step/start', data: { turn: 7, step: 3 } },
		requestHeader(),
	]);
	const emit = createRetryEmitter({ get: () => session });
	emit('s1', { kind: 'retry', attempt: 1, delayMs: 1500, code: 'TIMEOUT', maxRetries: 3 });

	const event = session.log.find((e) => e.type === 'llm/retry');
	assert.ok(event, '应追加 llm/retry');
	assert.equal(event.data.turn, 7);
	assert.equal(event.data.step, 3);
	assert.equal(event.data.retry, 1);
	assert.equal(event.data.delayMs, 1500);
	assert.equal(event.data.failure.code, 'TIMEOUT');
	assert.equal(typeof event.data.retryId, 'string');
	assert.ok(event.data.retryId.length > 0);
});

test('createRetryEmitter: 发 llm/retry-started 标记真正开始', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 2 } },
		{ type: 'step/start', data: { turn: 2, step: 1 } },
		requestHeader(),
	]);
	const emit = createRetryEmitter({ get: () => session });
	const scheduled = emit('s1', { kind: 'retry', attempt: 1, delayMs: 500, code: 'TIMEOUT' });
	emit('s1', { kind: 'retry-started', retryId: scheduled.retryId, attempt: 1 });

	const started = session.log.find((e) => e.type === 'llm/retry-started');
	assert.ok(started, '应追加 llm/retry-started');
	assert.equal(started.data.retryId, scheduled.retryId);
	assert.equal(started.data.turn, 2);
	assert.equal(started.data.step, 1);
	assert.equal(started.data.retry, 1);
});

test('createRetryEmitter: 我们发射的事件不会打乱后续坐标推导', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 6 } },
		{ type: 'step/start', data: { turn: 6, step: 2 } },
		requestHeader(),
	]);
	const emit = createRetryEmitter({ get: () => session });
	emit('s1', { kind: 'retry', attempt: 1, delayMs: 100, code: 'TIMEOUT' });
	emit('s1', { kind: 'retry', attempt: 2, delayMs: 200, code: 'TIMEOUT' });
	const events = session.log.filter((e) => e.type === 'llm/retry');
	assert.equal(events.length, 2, '两轮重试各发一次');
	assert.equal(events[0].data.turn, 6);
	assert.equal(events[1].data.turn, 6);
	assert.equal(events[1].data.retry, 2);
});

test('createRetryEmitter: 事件类型常量与宿主一致', () => {
	assert.equal(RETRY_EVENT_TYPES.scheduled, 'llm/retry');
	assert.equal(RETRY_EVENT_TYPES.started, 'llm/retry-started');
});

// ── 退化与容错 ──────────────────────────────────────────────────────────────

test('createRetryEmitter: 无 sessions 服务时静默返回空标记', () => {
	const emit = createRetryEmitter(undefined);
	assert.deepEqual(emit('s1', { kind: 'retry', attempt: 1, delayMs: 1, code: 'X' }), { emitted: false });
});

test('createRetryEmitter: session 不存在时静默跳过', () => {
	const emit = createRetryEmitter({ get: () => undefined });
	assert.equal(emit('s1', { kind: 'retry', attempt: 1, delayMs: 1, code: 'X' }).emitted, false);
});

test('createRetryEmitter: sessions.get 抛错时不打断请求', () => {
	const emit = createRetryEmitter({
		get: () => {
			throw new Error('boom');
		},
	});
	assert.equal(emit('s1', { kind: 'retry', attempt: 1, delayMs: 1, code: 'X' }).emitted, false);
});

test('createRetryEmitter: 拿不到 turn/step 时不发射，退回旧记录', () => {
	const session = fakeSession(); // 没有 turn/step
	const emit = createRetryEmitter({ get: () => session });
	const result = emit('s1', { kind: 'retry', attempt: 1, delayMs: 1, code: 'X' });
	assert.equal(result.emitted, false);
	assert.equal(session.log.filter((e) => e.type === 'llm/retry').length, 0);
});

test('createRetryEmitter: append 抛错只告警一次', () => {
	const warnings = [];
	const session = {
		id: 's1',
		log: [
			{ type: 'turn/start', data: { turn: 1 } },
			{ type: 'step/start', data: { turn: 1, step: 1 } },
			requestHeader(),
		],
		append() {
			throw new Error('closed');
		},
	};
	const emit = createRetryEmitter({ get: () => session }, { warn: (m) => warnings.push(m) });
	emit('s1', { kind: 'retry', chainId: 'c1', attempt: 1, delayMs: 1, code: 'X' });
	emit('s1', { kind: 'retry', chainId: 'c2', attempt: 1, delayMs: 1, code: 'X' });
	assert.equal(warnings.length, 1, '只告警一次');
});

test('createRetryEmitter: session.log 缩短或重建时从头重扫，不卡在旧坐标', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
		requestHeader(),
		{ type: 'user/message', data: {} },
		{ type: 'user/message', data: {} },
	]);
	const emit = createRetryEmitter({ get: () => session });
	const first = emit('s1', { kind: 'retry', chainId: 'c1', attempt: 1, delayMs: 100, code: 'TIMEOUT' });
	assert.equal(first.emitted, true);

	// 模拟日志重建/截断（新长度小于之前 scanned=6），进入 turn 2 / step 1。
	session.log.length = 0;
	session.log.push(
		{ type: 'turn/start', data: { turn: 2 } },
		{ type: 'step/start', data: { turn: 2, step: 1 } },
		requestHeader(),
	);
	const second = emit('s1', { kind: 'retry', chainId: 'c2', attempt: 1, delayMs: 100, code: 'TIMEOUT' });
	assert.equal(second.emitted, true);
	const latest = session.log.at(-1);
	assert.equal(latest.type, 'llm/retry');
	assert.equal(latest.data.turn, 2);
	assert.equal(latest.data.step, 1);
});

// ── 宿主链式校验（冷读会话日志时的硬规则）──────────────────────────────────

/** 造一条宿主认识的 `llm/retry`（只填校验用到的字段）。 */
function scheduled(retryId, retry, policyKey = 'llm-resilience') {
	return {
		type: 'llm/retry',
		data: { retryId, turn: 243, step: 1, provider: 'fallback', policyKey, retry },
	};
}

test('findRetryChainViolation: 复现线上损坏日志——同一步第二条链沿用常量 policyKey', () => {
	// 同一步里第一个 target 重试 3 次耗尽 → fallback 到第二个 target 又重试 3 次。
	// 两条链 policyKey 相同，第二条从 retry=1 重新开头 → 宿主判「跳号」，重开会话失败。
	const log = [
		scheduled('llm-resilience:1', 1),
		scheduled('llm-resilience:1', 2),
		scheduled('llm-resilience:1', 3),
		scheduled('llm-resilience:2', 1),
	];
	assert.match(findRetryChainViolation(log), /skips its policy attempt sequence/);
});

test('findRetryChainViolation: retryId 跨链复用', () => {
	const log = [
		scheduled('llm-resilience:1', 1),
		{ ...scheduled('llm-resilience:1', 1), data: { ...scheduled('llm-resilience:1', 1).data, turn: 244 } },
	];
	assert.match(findRetryChainViolation(log), /must keep one retryId per policy chain/);
});

test('findRetryChainViolation: request/header provider 不匹配会被检出', () => {
	const log = [
		{ type: 'turn/start', data: { turn: 243 } },
		{ type: 'step/start', data: { turn: 243, step: 1 } },
		requestHeader('deepseek-official'),
		scheduled('a', 1, 'policy-a'),
	];
	assert.match(findRetryChainViolation(log), /provider does not match/);
});

test('findRetryChainViolation: 孤儿或重复的 llm/retry-started 会被检出', () => {
	const orphan = [
		{ type: 'llm/retry-started', data: { retryId: 'missing', turn: 1, step: 1, retry: 1 } },
	];
	assert.match(findRetryChainViolation(orphan), /pairs no prior scheduled attempt/);

	const repeated = [
		scheduled('a', 1, 'policy-a'),
		{ type: 'llm/retry-started', data: { retryId: 'a', turn: 243, step: 1, retry: 1 } },
		{ type: 'llm/retry-started', data: { retryId: 'a', turn: 243, step: 1, retry: 1 } },
	];
	assert.match(findRetryChainViolation(repeated), /repeats one scheduled attempt/);
});

test('findRetryChainViolation: 每条链自己的 policyKey + 自己的 retryId 时通过', () => {
	const log = [
		scheduled('a', 1, 'policy-a'),
		scheduled('a', 2, 'policy-a'),
		scheduled('b', 1, 'policy-b'),
	];
	assert.equal(findRetryChainViolation(log), null);
});

test('createRetryEmitter: 同一步里 fallback 到下一个 target 的第二条链不违反宿主链式校验', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 243 } },
		{ type: 'step/start', data: { turn: 243, step: 1 } },
		requestHeader(),
	]);
	const emit = createRetryEmitter({ get: () => session });
	// chain-1 = 第一个 target 的 3 次重试；chain-2 = fallback 到第二个 target 的 3 次重试。
	for (const chainId of ['chain-1', 'chain-2']) {
		for (const attempt of [1, 2, 3]) {
			const result = emit('s1', {
				kind: 'retry',
				chainId,
				attempt,
				maxRetries: 3,
				delayMs: 100,
				code: 'TIMEOUT',
				provider: 'fallback',
			});
			assert.equal(result.emitted, true);
			assert.equal(
				emit('s1', { kind: 'retry-started', chainId, attempt }).emitted,
				true,
			);
		}
	}

	const retries = session.log.filter((e) => e.type === 'llm/retry');
	assert.equal(retries.length, 6);
	assert.notEqual(retries[0].data.policyKey, retries[3].data.policyKey, '第二条链必须换 policyKey');
	assert.equal(retries[3].data.retry, 1, '第二条链仍然从 1 计数（每个 target 各自的重试进度）');
	assert.equal(findRetryChainViolation(session.log), null, '整份日志必须能被宿主冷读接受');

	// 每条 started 都对应一条更早、同 retryId、同序号、同坐标的 scheduled。
	const started = session.log.filter((e) => e.type === 'llm/retry-started');
	assert.equal(started.length, 6);
	for (const event of started) {
		const index = session.log.indexOf(event);
		const pair = session.log
			.slice(0, index)
			.find(
				(e) =>
					e.type === 'llm/retry' &&
					e.data.retryId === event.data.retryId &&
					e.data.retry === event.data.retry,
			);
		assert.ok(pair, 'started 必须有更早的同序号 scheduled');
		assert.equal(event.data.turn, pair.data.turn);
		assert.equal(event.data.step, pair.data.step);
	}
});

test('createRetryEmitter: 进程重启后的新链不与日志里的旧链撞 retryId', () => {
	// 重启后发射器的计数器与缓存全部归零，chainId 也从 chain-1 重来；
	// 旧实现会再发一个 `llm-resilience:1`，与日志里的旧链撞车。
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
		requestHeader(),
	]);
	createRetryEmitter({ get: () => session })('s1', {
		kind: 'retry',
		chainId: 'chain-1',
		attempt: 1,
		delayMs: 100,
		code: 'TIMEOUT',
	});
	session.log.push(
		{ type: 'step/end', data: { turn: 1, step: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 2 } },
	);
	createRetryEmitter({ get: () => session })('s1', {
		kind: 'retry',
		chainId: 'chain-1',
		attempt: 1,
		delayMs: 100,
		code: 'TIMEOUT',
	});

	const retries = session.log.filter((e) => e.type === 'llm/retry');
	assert.equal(retries.length, 2);
	assert.notEqual(retries[0].data.retryId, retries[1].data.retryId);
	assert.equal(findRetryChainViolation(session.log), null);
});

test('createRetryEmitter: 调用方给的 policyKey 不采信——每条链一个，由发射器分配', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
		requestHeader(),
	]);
	const emit = createRetryEmitter({ get: () => session });
	emit('s1', { kind: 'retry', chainId: 'a', attempt: 1, delayMs: 100, code: 'TIMEOUT', policyKey: 'constant' });
	emit('s1', { kind: 'retry', chainId: 'b', attempt: 1, delayMs: 100, code: 'TIMEOUT', policyKey: 'constant' });
	const retries = session.log.filter((e) => e.type === 'llm/retry');
	assert.notEqual(retries[0].data.policyKey, 'constant');
	assert.notEqual(retries[0].data.policyKey, retries[1].data.policyKey);
	assert.equal(findRetryChainViolation(session.log), null);
});

test('createRetryEmitter: 没排出同序号 llm/retry 时不发 llm/retry-started，也不重复发射同一序号', () => {
	// 宿主要求 started 必须对应一条更早的同序号 scheduled，且同一 (retryId, retry) 只能启动一次。
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 2 } },
		{ type: 'step/start', data: { turn: 2, step: 1 } },
		requestHeader(),
	]);
	const emit = createRetryEmitter({ get: () => session });
	assert.equal(emit('s1', { kind: 'retry-started', chainId: 'chain-7', attempt: 1 }).emitted, false);
	emit('s1', { kind: 'retry', chainId: 'chain-8', attempt: 1, delayMs: 100, code: 'TIMEOUT' });
	assert.equal(emit('s1', { kind: 'retry-started', chainId: 'chain-8', attempt: 2 }).emitted, false);
	assert.equal(session.log.filter((e) => e.type === 'llm/retry-started').length, 0);
	assert.equal(emit('s1', { kind: 'retry-started', chainId: 'chain-8', attempt: 1 }).emitted, true);
	assert.equal(emit('s1', { kind: 'retry-started', chainId: 'chain-8', attempt: 1 }).emitted, false);
	assert.equal(session.log.filter((e) => e.type === 'llm/retry-started').length, 1);
	assert.equal(findRetryChainViolation(session.log), null);
});

test('createRetryEmitter: scheduled 排出失败（append 抛错）后，对应的 started 和后续 attempt 都不跳号写入', () => {
	const log = [
		{ type: 'turn/start', data: { turn: 3 } },
		{ type: 'step/start', data: { turn: 3, step: 1 } },
		requestHeader(),
	];
	let fail = true;
	const session = {
		id: 's1',
		log,
		append(type, data) {
			if (fail) throw new Error('closed');
			const event = { type, data, seq: log.length + 1 };
			log.push(event);
			return event.seq;
		},
	};
	const emit = createRetryEmitter({ get: () => session }, { warn: () => {} });
	assert.equal(emit('s1', { kind: 'retry', chainId: 'chain-9', attempt: 1, delayMs: 100, code: 'TIMEOUT' }).emitted, false);
	fail = false;
	assert.equal(emit('s1', { kind: 'retry-started', chainId: 'chain-9', attempt: 1 }).emitted, false);
	// attempt=1 没写进去，attempt=2 必须被拦下，不能在日志里直接从 retry=2 开头
	assert.equal(emit('s1', { kind: 'retry', chainId: 'chain-9', attempt: 2, delayMs: 100, code: 'TIMEOUT' }).emitted, false);
	assert.equal(log.filter((e) => e.type === 'llm/retry').length, 0);
	assert.equal(log.filter((e) => e.type === 'llm/retry-started').length, 0);
	assert.equal(findRetryChainViolation(log), null);
});

test('createRetryEmitter: 没有 request/header 或 provider 不匹配时不发射 llm/retry', () => {
	// 场景 1：尚未落盘 request/header
	const noHeader = fakeSession([
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
	]);
	const emitNoHeader = createRetryEmitter({ get: () => noHeader });
	assert.equal(
		emitNoHeader('s1', { kind: 'retry', chainId: 'c1', attempt: 1, delayMs: 100, code: 'TIMEOUT', provider: 'fallback' }).emitted,
		false,
	);
	assert.equal(noHeader.log.filter((e) => e.type === 'llm/retry').length, 0);

	// 场景 2：主对话直连 deepseek-official，而压缩/标题副请求走了 fallback
	const mismatch = fakeSession([
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
		requestHeader('deepseek-official'),
	]);
	const emitMismatch = createRetryEmitter({ get: () => mismatch });
	assert.equal(
		emitMismatch('s1', { kind: 'retry', chainId: 'title', attempt: 1, delayMs: 100, code: 'TIMEOUT', provider: 'fallback' }).emitted,
		false,
	);
	assert.equal(mismatch.log.filter((e) => e.type === 'llm/retry').length, 0);
	assert.equal(findRetryChainViolation(mismatch.log), null);
});

test('createRetryEmitter: 并发请求跨 step 边界时不再向新 step 追加，避免跳号与 retryId 跨链复用', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 5 } },
		{ type: 'step/start', data: { turn: 5, step: 1 } },
		requestHeader(),
	]);
	const emit = createRetryEmitter({ get: () => session });
	// 后台标题请求在 step 1 触发第 1 次重试
	assert.equal(
		emit('s1', { kind: 'retry', chainId: 'title-bg', attempt: 1, delayMs: 100, code: 'TIMEOUT' }).emitted,
		true,
	);
	// 等待期间主对话切到 step 2
	session.log.push(
		{ type: 'step/end', data: { turn: 5, step: 1 } },
		{ type: 'step/start', data: { turn: 5, step: 2 } },
	);
	// 标题请求的 attempt=2 不应写入 step 2（否则冷读必报跳号 + retryId 复用）
	assert.equal(
		emit('s1', { kind: 'retry', chainId: 'title-bg', attempt: 2, delayMs: 200, code: 'TIMEOUT' }).emitted,
		false,
	);
	assert.equal(session.log.filter((e) => e.type === 'llm/retry').length, 1);
	assert.equal(findRetryChainViolation(session.log), null);
});

test('createRetryEmitter: 超出 maxSessions / maxChains 上限时淘汰最老条目且后续仍安全', () => {
	const sessionsMap = new Map();
	const make = (id) => {
		const s = fakeSession([
			{ type: 'turn/start', data: { turn: 1 } },
			{ type: 'step/start', data: { turn: 1, step: 1 } },
			requestHeader(),
		]);
		s.id = id;
		sessionsMap.set(id, s);
		return s;
	};
	const emit = createRetryEmitter({ get: (id) => sessionsMap.get(id) }, undefined, {
		maxSessions: 2,
		maxChains: 2,
	});
	const s1 = make('s1');
	const s2 = make('s2');
	const s3 = make('s3');
	assert.equal(emit('s1', { kind: 'retry', chainId: 'c1', attempt: 1, delayMs: 10, code: 'TIMEOUT' }).emitted, true);
	assert.equal(emit('s2', { kind: 'retry', chainId: 'c2', attempt: 1, delayMs: 10, code: 'TIMEOUT' }).emitted, true);
	assert.equal(emit('s3', { kind: 'retry', chainId: 'c3', attempt: 1, delayMs: 10, code: 'TIMEOUT' }).emitted, true);
	// s1|c1 已被淘汰，其后续 attempt=2 必须被拒（不会跳号写坏 s1 日志），且新链仍可正常写
	assert.equal(emit('s1', { kind: 'retry', chainId: 'c1', attempt: 2, delayMs: 10, code: 'TIMEOUT' }).emitted, false);
	assert.equal(emit('s1', { kind: 'retry', chainId: 'c1-new', attempt: 1, delayMs: 10, code: 'TIMEOUT' }).emitted, true);
	for (const s of [s1, s2, s3]) {
		assert.equal(findRetryChainViolation(s.log), null);
	}
});
