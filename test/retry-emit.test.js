import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RETRY_EVENT_TYPES, createRetryEmitter, currentCoords } from '../lib/session-log.js';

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

test('createRetryEmitter: 同一 chainId 复用 retryId，换链递增', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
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
		],
		append() {
			throw new Error('closed');
		},
	};
	const emit = createRetryEmitter({ get: () => session }, { warn: (m) => warnings.push(m) });
	emit('s1', { kind: 'retry', attempt: 1, delayMs: 1, code: 'X' });
	emit('s1', { kind: 'retry', attempt: 2, delayMs: 1, code: 'X' });
	assert.equal(warnings.length, 1, '只告警一次');
});

test('createRetryEmitter: session.log 缩短或重建时从头重扫，不卡在旧坐标', () => {
	const session = fakeSession([
		{ type: 'turn/start', data: { turn: 1 } },
		{ type: 'step/start', data: { turn: 1, step: 1 } },
		{ type: 'user/message', data: {} },
		{ type: 'user/message', data: {} },
	]);
	const emit = createRetryEmitter({ get: () => session });
	const first = emit('s1', { kind: 'retry', chainId: 'c1', attempt: 1, delayMs: 100, code: 'TIMEOUT' });
	assert.equal(first.emitted, true);

	// 模拟日志重建/截断（新长度小于之前 scanned=5），进入 turn 2 / step 1。
	session.log.length = 0;
	session.log.push(
		{ type: 'turn/start', data: { turn: 2 } },
		{ type: 'step/start', data: { turn: 2, step: 1 } },
	);
	const second = emit('s1', { kind: 'retry', chainId: 'c2', attempt: 1, delayMs: 100, code: 'TIMEOUT' });
	assert.equal(second.emitted, true);
	const latest = session.log.at(-1);
	assert.equal(latest.type, 'llm/retry');
	assert.equal(latest.data.turn, 2);
	assert.equal(latest.data.step, 1);
});
